"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  FolderKanban,
  Columns3,
  ListChecks,
  BarChart3,
  Search,
  LogOut,
  Home,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "./IssueBadges";

interface WorkspaceNavProps {
  name: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
}

const LINKS = [
  { label: "Projects", href: "/projects", icon: FolderKanban },
  { label: "Board", href: "/board", icon: Columns3 },
  { label: "Backlog", href: "/backlog", icon: ListChecks },
  { label: "Reports", href: "/reports", icon: BarChart3 },
];

interface SearchResult {
  id: string;
  key: string;
  title: string;
  project: { key: string; name: string } | null;
}

export default function WorkspaceNav({ name, email, role }: WorkspaceNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setResults(data.issues || []);
          setOpen(true);
        }
      } catch {
        // silent: search is a convenience, not a critical path
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocumentClick);
    return () => document.removeEventListener("mousedown", onDocumentClick);
  }, []);

  const goToIssue = (key: string) => {
    setOpen(false);
    setQuery("");
    router.push(`/issues/${key}`);
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (/^[A-Za-z][A-Za-z0-9]{1,9}-\d+$/.test(trimmed)) {
      goToIssue(trimmed.toUpperCase());
      return;
    }
    if (results.length > 0) goToIssue(results[0].key);
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        toast.success("Logged out successfully");
        router.push("/login");
      }
    } catch {
      toast.error("Failed to log out");
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-2.5">
        <Link href="/projects" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <FolderKanban className="h-4 w-4" />
          </span>
          <span className="text-sm font-bold tracking-tight text-slate-900">Workspace</span>
        </Link>

        <nav className="flex items-center gap-1">
          {LINKS.map((link) => {
            const Icon = link.icon;
            const active = pathname === link.href || pathname.startsWith(link.href + "/");
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div ref={boxRef} className="relative ml-auto w-full sm:w-72">
          <form onSubmit={submitSearch}>
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => results.length > 0 && setOpen(true)}
                placeholder="Search issues or type SHOP-12"
                className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </form>

          {open && (query.trim().length >= 2) && (
            <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
              {searching && results.length === 0 && (
                <p className="px-3 py-3 text-xs text-slate-500">Searching…</p>
              )}
              {!searching && results.length === 0 && (
                <p className="px-3 py-3 text-xs text-slate-500">No issues found.</p>
              )}
              {results.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  onMouseDown={() => goToIssue(result.key)}
                  className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                >
                  <span className="font-mono text-[11px] font-semibold text-indigo-600">{result.key}</span>
                  <span className="line-clamp-1 text-xs text-slate-700">{result.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={role === "ADMIN" ? "/admin/dashboard" : "/employee/dashboard"}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Back to the classic dashboard"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>

          <div className="flex items-center gap-2 border-l border-slate-200 pl-2">
            <Avatar name={name} size="sm" title={`${name} · ${email}`} />
            <div className="hidden leading-tight sm:block">
              <p className="max-w-[130px] truncate text-xs font-semibold text-slate-800">{name}</p>
              <p className="text-[10px] text-slate-500">{role}</p>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
