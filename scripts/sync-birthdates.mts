// Busca agora, na Câmara e no Senado, a data de nascimento dos parlamentares que ainda não têm
// (a mesma busca da rotina semanal). A ALRS não publica a data: os estaduais são lançados à mão.
//   npx tsx --tsconfig tsconfig.json --env-file=.env.local scripts/sync-birthdates.mts
import { getDb } from "@/lib/db";
import { syncBirthdates } from "@/lib/data/birthdays";
import { sourceFor } from "@/lib/sources";

const r = await syncBirthdates(getDb(), { camara: sourceFor("camara"), senado: sourceFor("senado") });
console.log(`Datas gravadas: ${r.updated}; falhas (tentadas de novo na próxima vez): ${r.failed}.`);
process.exit(0);
