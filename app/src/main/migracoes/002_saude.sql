-- 002: planos de saúde. Só acrescenta (nunca recria tabela): mensalidade de cada vida, em reais (como contratos.premio).
-- NULL = valor não informado. A validação (maior que zero, até 2 casas) fica no repositório.
ALTER TABLE beneficiarios ADD COLUMN valor_mensal REAL;
