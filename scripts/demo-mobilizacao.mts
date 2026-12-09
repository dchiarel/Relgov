// Dados FICTÍCIOS da mobilização (empresas "[DEMO]", disparos, conversa no WhatsApp) na base de demonstração.
//
// Uso: npm run demo:mobilizacao   (na base .data/demo, sem apagá-la; pode rodar de novo, não duplica)
// O `npm run demo:seed` já chama a mesma função ao montar a base do zero.
//
// Sem DEMO_MODE=1, recusa qualquer base que não seja a de demonstração e qualquer base com empresas de outra origem.
import { getDb } from "@/lib/db";
import { demoRefusal, seedMobilizationDemo } from "@/lib/data/mobilization/demo";

const db = getDb();
const refusal = await demoRefusal(db, { DEMO_MODE: process.env.DEMO_MODE, DATABASE_URL: process.env.DATABASE_URL });
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
const r = await seedMobilizationDemo(db);
console.log(
  `Mobilização (demonstração): ${r.companies} empresas, ${r.people} pessoas, ${r.consents} consentimentos, ` +
    `${r.interests} interesses em projetos, ${r.dispatches} disparos concluídos (${r.deliveries} entregas), ${r.waiting} conversa à espera da equipe.`,
);
process.exit(0);
