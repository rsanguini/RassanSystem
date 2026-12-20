# Campos por produto (extraído do documento do projeto aprovado em 20/12/2026)

Cada produto tem campos próprios para a ficha do contrato não ter campos vazios sem sentido (condomínio não tem placa).
Só produto, seguradora e fim da vigência são obrigatórios no contrato (regra do plano); o resto pode ser completado depois,
exceto onde indicado.

| Produto (id) | Dados específicos |
|---|---|
| Automóvel / proteção veicular (automovel) | Placa, modelo, ano, tipo de proteção |
| Celular (celular) | Marca, modelo, IMEI |
| Residencial (residencial) | Endereço do imóvel, casa ou apartamento |
| Vida (vida) | Beneficiários indicados, capital segurado |
| Viagem (viagem) | Destino, datas de ida e volta, viajantes |
| Empresarial (empresarial) | CNPJ, endereço, atividade |
| Condomínios (condominios) | Nome, endereço, síndico responsável |
| Risco de engenharia (risco_engenharia) | Obra, local, prazo da obra |
| Convênios médicos e saúde (convenios_saude) | Operadora, tipo (individual, familiar ou empresarial), beneficiários, aniversário do contrato |
| Serviços (servicos) | Descrição do serviço, local, data |

Contrato (todos): produto, seguradora ou operadora, número da apólice, início e fim da vigência, prêmio, forma de pagamento, situação.
Beneficiário (só planos de saúde): nome, nascimento, titular ou dependente, entrada e saída. Em planos empresariais mostra-se a quantidade de beneficiários ativos.
Plano de saúde: aniversário do contrato (reajuste) é exigido.
Regras: nada é apagado (cancelar muda situação e registra data e motivo; pode reativar); confirmação antes de cancelar/trocar vigência.
