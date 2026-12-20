-- Datas são TEXT ISO (AAAA-MM-DD). Valores de listas seguem src/shared/tipos.ts.

CREATE TABLE clientes (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('pessoa', 'empresa')),
  documento TEXT,
  documento_digitos TEXT,
  telefone TEXT,
  email TEXT,
  observacao TEXT,
  pasta_relativa TEXT,
  criado_em TEXT NOT NULL,
  apagado_em TEXT
);
CREATE INDEX idx_clientes_nome ON clientes (nome COLLATE NOCASE);
CREATE INDEX idx_clientes_documento ON clientes (documento_digitos);

CREATE TABLE contratos (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES clientes (id),
  produto TEXT NOT NULL CHECK (produto IN (
    'automovel', 'celular', 'residencial', 'vida', 'viagem',
    'empresarial', 'condominios', 'risco_engenharia', 'convenios_saude', 'servicos')),
  seguradora TEXT NOT NULL,
  numero_apolice TEXT,
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL,
  premio REAL,
  forma_pagamento TEXT,
  situacao TEXT NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'cancelado')),
  situacao_renovacao TEXT NOT NULL DEFAULT 'sem_contato' CHECK (situacao_renovacao IN (
    'sem_contato', 'aguardando_cliente', 'em_negociacao', 'renovado', 'nao_renovou')),
  cancelado_em TEXT,
  motivo_cancelamento TEXT,
  renovado_de INTEGER REFERENCES contratos (id),
  campos_produto TEXT NOT NULL DEFAULT '{}',
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_contratos_fim ON contratos (fim);
CREATE INDEX idx_contratos_cliente ON contratos (cliente_id);

CREATE TABLE beneficiarios (
  id INTEGER PRIMARY KEY,
  contrato_id INTEGER NOT NULL REFERENCES contratos (id),
  nome TEXT NOT NULL,
  documento TEXT,
  nascimento TEXT,
  parentesco TEXT,
  entrada TEXT,
  saida TEXT
);
CREATE INDEX idx_beneficiarios_contrato ON beneficiarios (contrato_id);

CREATE TABLE cotacoes (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES clientes (id),
  produto TEXT NOT NULL CHECK (produto IN (
    'automovel', 'celular', 'residencial', 'vida', 'viagem',
    'empresarial', 'condominios', 'risco_engenharia', 'convenios_saude', 'servicos')),
  origem TEXT NOT NULL CHECK (origem IN ('whatsapp', 'instagram', 'indicacao')),
  etapa TEXT NOT NULL DEFAULT 'nova' CHECK (etapa IN ('nova', 'enviada', 'aguardando', 'fechada', 'perdida')),
  retornar_em TEXT,
  motivo_perda TEXT,
  contrato_id INTEGER REFERENCES contratos (id),
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_cotacoes_cliente ON cotacoes (cliente_id);

CREATE TABLE sinistros (
  id INTEGER PRIMARY KEY,
  contrato_id INTEGER NOT NULL REFERENCES contratos (id),
  data TEXT NOT NULL,
  tipo TEXT,
  situacao TEXT NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto', 'em_analise', 'pago', 'negado', 'encerrado')),
  descricao TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_sinistros_contrato ON sinistros (contrato_id);

CREATE TABLE documentos (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES clientes (id),
  contrato_id INTEGER REFERENCES contratos (id),
  cotacao_id INTEGER REFERENCES cotacoes (id),
  sinistro_id INTEGER REFERENCES sinistros (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('cotacao', 'apolice', 'proposta', 'boleto', 'outro')),
  caminho_relativo TEXT NOT NULL UNIQUE,
  nome_original TEXT NOT NULL,
  data TEXT,
  seguradora TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_documentos_cliente ON documentos (cliente_id);

CREATE TABLE historico (
  id INTEGER PRIMARY KEY,
  entidade TEXT NOT NULL,
  entidade_id INTEGER NOT NULL,
  evento TEXT NOT NULL,
  detalhe TEXT,
  em TEXT NOT NULL
);
CREATE INDEX idx_historico_entidade ON historico (entidade, entidade_id);
