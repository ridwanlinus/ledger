import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="text-3xl font-semibold text-slate-300">404</div>
        <h1 className="mt-2 text-lg font-semibold text-slate-900">Data tidak ditemukan</h1>
        <p className="mt-1 text-sm text-slate-500">
          Data yang Anda cari tidak tersedia untuk daerah Anda.
        </p>
        <Link href="/dashboard" className="btn-primary mt-5">
          Kembali ke dasbor
        </Link>
      </div>
    </main>
  );
}
