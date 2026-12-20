import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomInt,
  scryptSync,
} from "node:crypto";

export type ArquivoChaves = {
  versao: 1;
  salSenha: string;
  chaveMestraPorSenha: string;
  salCodigo: string;
  chaveMestraPorCodigo: string;
};

export class SenhaIncorreta extends Error {
  constructor(mensagem = "Senha incorreta.") {
    super(mensagem);
    this.name = "SenhaIncorreta";
    Object.setPrototypeOf(this, SenhaIncorreta.prototype);
  }
}

export class CodigoIncorreto extends Error {
  constructor(mensagem = "Código de recuperação incorreto.") {
    super(mensagem);
    this.name = "CodigoIncorreto";
    Object.setPrototypeOf(this, CodigoIncorreto.prototype);
  }
}

export class ArquivoChavesInvalido extends Error {
  constructor(
    mensagem = "O arquivo de chaves está corrompido. Use o código de recuperação ou restaure um backup.",
  ) {
    super(mensagem);
    this.name = "ArquivoChavesInvalido";
    Object.setPrototypeOf(this, ArquivoChavesInvalido.prototype);
  }
}

const TAM_CHAVE = 32;
const TAM_SAL = 16;
const TAM_NONCE = 12;
const TAM_TAG = 16;
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
// sem 0, O, 1, I
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function derivar(segredo: string, sal: Buffer): Buffer {
  return scryptSync(
    Buffer.from(segredo.normalize("NFC"), "utf8"),
    sal,
    TAM_CHAVE,
    SCRYPT,
  );
}

function embrulhar(chaveMestra: Buffer, chaveDerivada: Buffer): Buffer {
  const nonce = randomBytes(TAM_NONCE);
  const cifra = createCipheriv("aes-256-gcm", chaveDerivada, nonce);
  const texto = Buffer.concat([cifra.update(chaveMestra), cifra.final()]);
  return Buffer.concat([nonce, texto, cifra.getAuthTag()]);
}

// Devolve null se a etiqueta GCM não confere ou o formato é inválido.
function desembrulhar(dados: Buffer, chaveDerivada: Buffer): Buffer | null {
  try {
    const nonce = dados.subarray(0, TAM_NONCE);
    const tag = dados.subarray(dados.length - TAM_TAG);
    const texto = dados.subarray(TAM_NONCE, dados.length - TAM_TAG);
    const decifra = createDecipheriv("aes-256-gcm", chaveDerivada, nonce);
    decifra.setAuthTag(tag);
    return Buffer.concat([decifra.update(texto), decifra.final()]);
  } catch {
    return null;
  }
}

const BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function lerBase64(valor: unknown, tamanho: number): Buffer {
  if (typeof valor !== "string" || !BASE64.test(valor))
    throw new ArquivoChavesInvalido();
  const dados = Buffer.from(valor, "base64");
  if (dados.length !== tamanho) throw new ArquivoChavesInvalido();
  return dados;
}

function validar(
  arquivo: ArquivoChaves,
  campoSal: "salSenha" | "salCodigo",
  campoBlob: "chaveMestraPorSenha" | "chaveMestraPorCodigo",
): { sal: Buffer; blob: Buffer } {
  if (
    typeof arquivo !== "object" ||
    arquivo === null ||
    (arquivo as { versao?: unknown }).versao !== 1
  ) {
    throw new ArquivoChavesInvalido();
  }
  return {
    sal: lerBase64(arquivo[campoSal], TAM_SAL),
    blob: lerBase64(arquivo[campoBlob], TAM_NONCE + TAM_CHAVE + TAM_TAG),
  };
}

function gerarCodigo(): string {
  const grupos: string[] = [];
  for (let g = 0; g < 5; g++) {
    let grupo = "";
    for (let i = 0; i < 5; i++) grupo += ALFABETO[randomInt(ALFABETO.length)];
    grupos.push(grupo);
  }
  return grupos.join("-");
}

function normalizarCodigo(codigo: string): string {
  return codigo.toUpperCase().replace(/[\s-]/g, "");
}

export function criarChaves(senha: string): {
  chaveMestra: Buffer;
  arquivo: ArquivoChaves;
  codigoRecuperacao: string;
} {
  const chaveMestra = randomBytes(TAM_CHAVE);
  const codigoRecuperacao = gerarCodigo();
  const salSenha = randomBytes(TAM_SAL);
  const salCodigo = randomBytes(TAM_SAL);
  const arquivo: ArquivoChaves = {
    versao: 1,
    salSenha: salSenha.toString("base64"),
    chaveMestraPorSenha: embrulhar(
      chaveMestra,
      derivar(senha, salSenha),
    ).toString("base64"),
    salCodigo: salCodigo.toString("base64"),
    chaveMestraPorCodigo: embrulhar(
      chaveMestra,
      derivar(normalizarCodigo(codigoRecuperacao), salCodigo),
    ).toString("base64"),
  };
  return { chaveMestra, arquivo, codigoRecuperacao };
}

export function abrirComSenha(arquivo: ArquivoChaves, senha: string): Buffer {
  const { sal, blob } = validar(arquivo, "salSenha", "chaveMestraPorSenha");
  const chave = desembrulhar(blob, derivar(senha, sal));
  if (!chave) throw new SenhaIncorreta();
  return chave;
}

export function abrirComCodigo(arquivo: ArquivoChaves, codigo: string): Buffer {
  const { sal, blob } = validar(arquivo, "salCodigo", "chaveMestraPorCodigo");
  const chave = desembrulhar(blob, derivar(normalizarCodigo(codigo), sal));
  if (!chave) throw new CodigoIncorreto();
  return chave;
}

export function trocarSenha(
  arquivo: ArquivoChaves,
  chaveMestra: Buffer,
  novaSenha: string,
): ArquivoChaves {
  if (!Buffer.isBuffer(chaveMestra) || chaveMestra.length !== TAM_CHAVE) {
    throw new Error("A chave mestra deve ter 32 bytes.");
  }
  const salSenha = randomBytes(TAM_SAL);
  return {
    ...arquivo,
    salSenha: salSenha.toString("base64"),
    chaveMestraPorSenha: embrulhar(
      chaveMestra,
      derivar(novaSenha, salSenha),
    ).toString("base64"),
  };
}
