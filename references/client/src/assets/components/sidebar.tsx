import { Link, useLocation } from "wouter";
import { cn } from "@lib/utils";

interface SidebarProps {
  className?: string;
}

export default function Sidebar({ className }: SidebarProps) {
  const [location] = useLocation();
  const isEditFromAllTests =
    typeof window !== "undefined" &&
    location.startsWith("/admin/create-") &&
    new URLSearchParams(window.location.search).get("from") === "all-tests";

  const navItems = [
    { href: "/admin/tests", label: "All Tests", icon: "fas fa-file-alt" },
    { href: "/admin/create-reading-test", label: "Create Reading Test", icon: "fas fa-plus-circle" },
    { href: "/admin/create-listening-test", label: "Create Listening Test", icon: "fas fa-plus-circle" },
    { href: "/admin/create-writing-test", label: "Create Writing Test", icon: "fas fa-plus-circle" },
    { href: "/admin/create-speaking-test", label: "Create Speaking Test", icon: "fas fa-plus-circle" },
    { href: "/admin/users", label: "User Management", icon: "fas fa-users" },
    { href: "/practice/reading", label: "User Dashboard", icon: "fas fa-user" },
  ];

  return (
    <aside className={cn("flex w-80 flex-col bg-white/90 shadow-lg backdrop-blur", className)}>
      <div className="border-b border-slate-200 px-6 py-6">
        <div className="flex items-center space-x-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-green">
            <i className="fas fa-graduation-cap text-lg text-white"></i>
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">IELTS Admin</h1>
            <p className="text-sm text-slate-500">Test Management</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-2 px-4 py-6">
        {navItems.map((item) => (
          <Link key={item.href} href={item.href}>
            <div
              className={cn(
                "sidebar-link",
                isEditFromAllTests && item.href.startsWith("/admin/create-") && "opacity-60",
                (location === item.href || (item.href === "/admin/tests" && isEditFromAllTests)) && "active",
                item.href !== "/admin/tests" && location.startsWith(item.href) && "active"
              )}
            >
              <i className={cn(item.icon, "mr-3 h-5 w-5")}></i>
              {item.label}
            </div>
          </Link>
        ))}
      </nav>

      <div className="border-t border-slate-200 px-4 py-4">
        <div className="flex items-center space-x-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-green">
            <span className="text-sm font-medium text-white">AD</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">Admin User</p>
            <p className="truncate text-xs text-slate-500">huynguyen@ielts.com</p>
          </div>
          <button className="text-slate-400 hover:text-slate-600">
            <i className="fas fa-ellipsis-v"></i>
          </button>
        </div>
      </div>
    </aside>
  );
}
