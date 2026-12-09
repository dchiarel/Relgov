// Classifica as ações já importadas do CMS antigo pelo tipo de pedido e liga cada uma ao
// parlamentar, quando a ação é de uma pessoa só e o nome casa com um parlamentar da Casa.
// Rodar uma vez depois de atualizar o RelGov; a importação de ações já faz isso sozinha.
//
// Uso: npm run cms:pedidos
import { getDb } from "@/lib/db";
import { linkCmsRequests } from "@/lib/data/requests";

const r = await linkCmsRequests(getDb());
console.log(`Ações do CMS com pedido: ${r.classified}. Ligadas a um parlamentar: ${r.linked}.`);
process.exit(0);
