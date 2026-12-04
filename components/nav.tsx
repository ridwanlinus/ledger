"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Role = "SYSADMIN" | "PIC";

type Item = { href: string; label: string };
type Section = { title: string; items: Item[] };

const baseSections: Section[] = [
  { title: "Ringkasan", items: [{ href: "/dashboard", label: "Dasbor" }] },
  {
    title: "Pembukuan",
    items: [
      { href: "/cash-book", label: "Buku Kas" },
      { href: "/journals", label: "Jurnal" },
      { href: "/ledger", label: "Buku Besar" },
    ],
  },
  {
    title: "Laporan",
    items: [
      { href: "/reports/nl", label: "Neraca Lajur" },
      { href: "/reports/bs", label: "Neraca" },
      { href: "/reports/is", label: "Rugi Laba" },
    ],
  },
  {
    title: "Pajak",
    items: [
      { href: "/tax", label: "Rekap Pajak" },
      { href: "/tax/documents", label: "Dokumen Pajak" },
    ],
  },
  {
    title: "Operasional",
    items: [
      { href: "/po", label: "PO Progress" },
      { href: "/import", label: "Import Data" },
    ],
  },
  {
    title: "Master",
    items: [
      { href: "/master/coa", label: "Chart of Account" },
      { href: "/master/event-codes", label: "Kode Event" },
      { href: "/master/settings", label: "Pengaturan" },
    ],
  },
];

const adminSection: Section = {
  title: "Sistem",
  items: [
    { href: "/admin/users", label: "Pengguna" },
    { href: "/admin/periods", label: "Periode" },
    { href: "/admin/audit", label: "Audit Log" },
  ],
};

export function sectionsFor(role: Role): Section[] {
  return role === "SYSADMIN" ? [...baseSections, adminSection] : baseSections;
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ role }: { role: Role }) {
  const pathname = usePathname();
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
      {sectionsFor(role).map((section) => (
        <div key={section.title}>
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            {section.title}
          </div>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`block rounded-md px-2.5 py-1.5 text-sm transition ${
                      active
                        ? "bg-teal-50 font-medium text-teal-800"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function MobileNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const items = sectionsFor(role).flatMap((s) => s.items);
  return (
    <div className="lg:hidden">
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 py-1.5">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs ${
                active ? "bg-teal-700 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
