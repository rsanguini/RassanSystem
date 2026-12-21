-- 003: registro rápido. Só acrescenta colunas que aceitam NULL (nunca recria tabela; o CHECK de contratos.situacao fica igual).
-- Pedido de cancelamento em andamento: o contrato continua 'ativo' até a seguradora confirmar.
ALTER TABLE contratos ADD COLUMN cancelamento_solicitado_em TEXT;
ALTER TABLE contratos ADD COLUMN cancelamento_pedido_motivo TEXT;
-- Renovação em andamento: quando voltar a falar com o cliente e uma anotação curta.
ALTER TABLE contratos ADD COLUMN renovacao_retornar_em TEXT;
ALTER TABLE contratos ADD COLUMN renovacao_nota TEXT;
