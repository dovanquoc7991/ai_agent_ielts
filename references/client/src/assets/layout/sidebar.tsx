import {
  Home,
  BookOpen,
  Headphones,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { me } from "@/assets/hooks/use-user";

export default function Sidebar() {
  const [location] = useLocation();
  const { data: user } = me();

  const navigationItems = [{ path: "/", icon: Home, label: "Dashboard" }];

  const practiceItems = [
    { path: "/reading", icon: BookOpen, label: "Reading Practice" },
    { path: "/listening", icon: Headphones, label: "Listening Practice" },
  ];

  const trackingItems = [{ path: "/progress", icon: TrendingUp, label: "Performance" }];

  const settingItems = [
    { path: "/register", icon: UserPlus, label: "Add user" },
  ];

  const NavItem = ({ path, icon: Icon, label }: { path: string; icon: any; label: string }) => {
    const isActive = location === path;

    return (
      <Link href={path}>
        <a
          className={`flex items-center space-x-3 rounded-lg p-3 transition-colors ${
            isActive
              ? "bg-slate-100 text-slate-900 font-medium"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Icon size={20} />
          <span>{label}</span>
        </a>
      </Link>
    );
  };

  return (
    <aside className="fixed left-0 top-16 bottom-0 w-60 overflow-y-auto border-r border-slate-200 bg-white/90 shadow-sm backdrop-blur">
      <div className="p-6">
        <nav className="space-y-2">
          {navigationItems.map((item) => (
            <NavItem key={item.path} {...item} />
          ))}

          <div className="pt-4">
            <h3 className="mb-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
              Practice Skills
            </h3>
            {practiceItems.map((item) => (
              <NavItem key={item.path} {...item} />
            ))}
          </div>

          <div className="pt-4">
            <h3 className="mb-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
              Track Progress
            </h3>
            {trackingItems.map((item) => (
              <NavItem key={item.path} {...item} />
            ))}
          </div>

          {user?.role === "admin" && (
            <div className="pt-4">
              <h3 className="mb-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                Settings
              </h3>
              {settingItems.map((item) => (
                <NavItem key={item.path} {...item} />
              ))}
            </div>
          )}
        </nav>
      </div>
    </aside>
  );
}
