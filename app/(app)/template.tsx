/** Cada tela entra com um leve esmaecer (sem movimento para quem pediu menos movimento). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
