import Sidebar from "./Sidebar";
import { IconBell, IconMail, IconSearch } from "./Icons";

const projectRef = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace("https://", "").split(".")[0];
const supabaseUrl = projectRef ? `https://supabase.com/dashboard/project/${projectRef}/editor` : "https://supabase.com/dashboard";

export default function Shell({ children, openActions }: { children: React.ReactNode; openActions?: number }) {
  return (
    <div className="frame">
      <Sidebar supabaseUrl={supabaseUrl} openActions={openActions} />
      <div className="main">
        <header className="topbar">
          <form action="/tenants" className="search">
            <IconSearch size={16} />
            <input name="q" placeholder="Search tenant" />
            <kbd>↵</kbd>
          </form>
          <div className="top-right">
            <span className="icon-btn"><IconMail size={17} /></span>
            <span className="icon-btn"><IconBell size={17} /></span>
            <div className="user">
              <div className="avatar avatar-lg" style={{ background: "#f4c7a1" }}>SV</div>
              <div>
                <div className="user-name">Leasing team</div>
                <div className="user-sub">Summarecon Villaggio Outlets</div>
              </div>
            </div>
          </div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
