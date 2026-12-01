import React, { useState } from 'react';
import { Check, Code, Database, ExternalLink, RefreshCw, X } from 'lucide-react';
import { SUPABASE_BOOKS_VENDOR_SQL } from '../../lib/booksVendorSql';

interface BooksVendorSqlModalProps {
  open: boolean;
  onClose: () => void;
  dbStatus: {
    allReady: boolean;
    readyCount: number;
    totalCount: number;
    missingTables: string[];
  } | null;
  onRecheck: () => Promise<void>;
  setToast: (msg: string) => void;
}

export default function BooksVendorSqlModal({
  open,
  onClose,
  dbStatus,
  onRecheck,
  setToast,
}: BooksVendorSqlModalProps) {
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(SUPABASE_BOOKS_VENDOR_SQL);
    setCopied(true);
    setToast('Copied complete Books Vendor PostgreSQL schema SQL to clipboard.');
    setTimeout(() => setCopied(false), 3000);
  };

  const handleCheck = async () => {
    setChecking(true);
    await onRecheck();
    setChecking(false);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0b213d] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <Database className="h-5 w-5 text-sky-300" />
            <div>
              <h3 className="text-base font-bold leading-tight">
                Books Vendor PostgreSQL & Supabase Schema
              </h3>
              <p className="text-xs text-slate-300">
                15 normalized relational tables with foreign keys, JSONB schedules, and RLS policies
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-700">
              Live Supabase Tables:{' '}
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {dbStatus ? `${dbStatus.readyCount} / ${dbStatus.totalCount}` : 'Checking...'}
              </span>
            </span>
            {dbStatus && !dbStatus.allReady && (
              <span className="text-amber-700">
                Pending tables are persisted locally until you execute this SQL in Supabase.
              </span>
            )}
            {dbStatus?.allReady && (
              <span className="font-semibold text-emerald-700">
                All tables verified live in Supabase PostgreSQL.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCheck}
            disabled={checking}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Verify Tables
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-950 p-4 text-slate-200">
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
            {SUPABASE_BOOKS_VENDOR_SQL}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-xs text-slate-500">
            Paste in Supabase Dashboard &rarr; SQL Editor &rarr; Run to activate cloud persistence across all devices.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#12375d]"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Code className="h-4 w-4" />}
              {copied ? 'SQL Copied' : 'Copy SQL'}
            </button>
            <a
              href="https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <ExternalLink className="h-4 w-4" />
              Open SQL Editor
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
