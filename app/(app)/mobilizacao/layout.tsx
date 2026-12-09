import { MobilizationTabs } from "./tabs";

export default function MobilizacaoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <MobilizationTabs />
      {children}
    </div>
  );
}
