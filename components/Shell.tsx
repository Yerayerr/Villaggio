import Sidebar from "./Sidebar";
import LangToggle from "./LangToggle";
import { IconBell, IconMail, IconSearch } from "./Icons";
import { getLang } from "@/lib/lang";

const projectRef = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace("https://", "").split(".")[0];
const supabaseUrl = projectRef ? `https://supabase.com/dashboard/project/${projectRef}/editor` : "https://supabase.com/dashboard";

export default async function Shell({ children, openActions }: { children: React.ReactNode; openActions?: number }) {
  const { lang, t } = await getLang();
  return (
    <div className="frame">
      <Sidebar supabaseUrl={supabaseUrl} openActions={openActions} t={{ dashboard: t.dashboard, tenants: t.tenants, relief: t.relief, rentChanges: t.rentChanges, trends: t.trends, actions: t.actions, menu: t.menu, general: t.general, editData: t.editData, help: t.help, liveTitle: t.liveTitle, liveSub: t.liveSub, openTables: t.openTables, brandSub: t.brandSub, changes: t.changes, upload: t.upload, rankings: t.rankings, budget: t.budget }} />
      <div className="main">
        <header className="topbar">
          <form action="/tenants" className="search">
            <IconSearch size={16} />
            <input name="q" placeholder={t.search} />
            <kbd>↵</kbd>
          </form>
          <div className="top-right">
            <LangToggle lang={lang} />
            <span className="icon-btn"><IconMail size={17} /></span>
            <span className="icon-btn"><IconBell size={17} /></span>
            <div className="user">
              <div className="avatar avatar-lg" style={{ background: "#f4c7a1" }}>SV</div>
              <div>
                <div className="user-name">{t.team}</div>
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
