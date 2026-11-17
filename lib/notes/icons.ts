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
