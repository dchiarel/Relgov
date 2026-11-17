/**
 * Galeria de símbolos dos argumentos: ícones Tabler de traço, da mesma família do aplicativo.
 * A nota guarda só a chave (ex.: "IconScale"); o componente é resolvido na hora de desenhar.
 */
export const NOTE_ICON_GROUPS: { label: string; icons: string[] }[] = [
  { label: "Economia", icons: ["IconCoin", "IconChartLine", "IconChartBar", "IconTrendingUp", "IconTrendingDown", "IconCash", "IconWallet", "IconPercentage", "IconBuildingBank"] },
  { label: "Tributos", icons: ["IconReceiptTax", "IconReceipt", "IconCalculator", "IconFileInvoice"] },
  { label: "Trabalho", icons: ["IconUsers", "IconBriefcase", "IconUserCheck", "IconUserMinus", "IconClock", "IconCalendarTime"] },
  { label: "Comércio e serviços", icons: ["IconBuildingStore", "IconShoppingCart", "IconTruck", "IconPackage", "IconBuildingWarehouse", "IconBuildingFactory", "IconTools"] },
  { label: "Turismo", icons: ["IconPlane", "IconBed", "IconMapPin", "IconBeach"] },
  { label: "Jurídico", icons: ["IconGavel", "IconScale", "IconFileCertificate", "IconBook", "IconShieldCheck", "IconFileText"] },
  { label: "Riscos", icons: ["IconAlertTriangle", "IconAlertOctagon", "IconLock", "IconBan", "IconArrowsShuffle", "IconArrowsDiff"] },
  { label: "Tempo", icons: ["IconHourglass", "IconCalendar"] },
  { label: "Sociedade", icons: ["IconWorld", "IconWorldOff", "IconHome", "IconHeartHandshake", "IconLeaf", "IconSchool", "IconStethoscope", "IconBulb", "IconTargetArrow"] },
];

export const NOTE_ICONS: string[] = NOTE_ICON_GROUPS.flatMap((g) => g.icons);
const SET = new Set(NOTE_ICONS);

export const isNoteIcon = (key: string) => SET.has(key);
export const DEFAULT_NOTE_ICON = "IconFileText";

/** Nome de cada símbolo em português: lido pelo leitor de tela e mostrado ao passar o mouse. */
export const NOTE_ICON_LABEL: Record<string, string> = {
  IconCoin: "Moeda",
  IconChartLine: "Gráfico de linha",
  IconChartBar: "Gráfico de barras",
  IconTrendingUp: "Alta",
  IconTrendingDown: "Queda",
  IconCash: "Dinheiro",
  IconWallet: "Carteira",
  IconPercentage: "Percentual",
  IconBuildingBank: "Banco",
  IconReceiptTax: "Imposto",
  IconReceipt: "Recibo",
  IconCalculator: "Calculadora",
  IconFileInvoice: "Nota fiscal",
  IconUsers: "Pessoas",
  IconBriefcase: "Emprego",
  IconUserCheck: "Contratação",
  IconUserMinus: "Demissão",
  IconClock: "Jornada",
  IconCalendarTime: "Escala",
  IconBuildingStore: "Loja",
  IconShoppingCart: "Consumo",
  IconTruck: "Transporte",
  IconPackage: "Mercadoria",
  IconBuildingWarehouse: "Armazém",
  IconBuildingFactory: "Indústria",
  IconTools: "Serviços",
  IconPlane: "Viagem",
  IconBed: "Hospedagem",
  IconMapPin: "Destino",
  IconBeach: "Lazer",
  IconGavel: "Decisão judicial",
  IconScale: "Equilíbrio jurídico",
  IconFileCertificate: "Certificado",
  IconBook: "Legislação",
  IconShieldCheck: "Segurança jurídica",
  IconFileText: "Documento",
  IconAlertTriangle: "Alerta",
  IconAlertOctagon: "Risco grave",
  IconLock: "Restrição",
  IconBan: "Proibição",
  IconArrowsShuffle: "Incerteza",
  IconArrowsDiff: "Desequilíbrio",
  IconHourglass: "Prazo",
  IconCalendar: "Data",
  IconWorld: "Mundo",
  IconWorldOff: "Isolamento",
  IconHome: "Família",
  IconHeartHandshake: "Cooperação",
  IconLeaf: "Meio ambiente",
  IconSchool: "Educação",
  IconStethoscope: "Saúde",
  IconBulb: "Inovação",
  IconTargetArrow: "Objetivo",
};
