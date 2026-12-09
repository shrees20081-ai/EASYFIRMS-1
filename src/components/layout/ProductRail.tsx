import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Briefcase, Download, Settings } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { useAuth } from '../../context/AuthContext';

export function ProductRail({ onNavigateGuard }: { onNavigateGuard?: (to: string) => boolean }) {
  const { isSuperAdmin } = useAuth();
  const { pathname } = useLocation();

  const inBooks = pathname.startsWith('/pms/books');
  const inAccount = pathname.startsWith('/account');
  const inPms = pathname.startsWith('/pms') && !inBooks;

  const handleLinkClick = (e: React.MouseEvent, to: string) => {
    if (onNavigateGuard && !onNavigateGuard(to)) {
      e.preventDefault();
    }
  };

  return (
    <aside className="hidden md:flex w-16 shrink-0 bg-[#0F172A] text-slate-300 flex-col items-center py-3 justify-between border-r border-slate-800 z-30">
      <div className="flex flex-col items-center gap-3 w-full">
        <Link
          to="/pms/dashboard"
          onClick={(e) => handleLinkClick(e, '/pms/dashboard')}
          title="EASYFIRMS Home"
        >
          <BrandLogo variant="rail" />
        </Link>

        <div className="w-full px-1.5 flex flex-col gap-1.5 mt-2">
          <Link
            to="/pms/dashboard"
            onClick={(e) => handleLinkClick(e, '/pms/dashboard')}
            className={`flex flex-col items-center justify-center py-2 rounded-lg text-[10px] font-medium transition-colors whitespace-nowrap ${
              inPms
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Briefcase className="w-4 h-4 mb-1" />
            <span>PMS</span>
          </Link>
          <Link
            to="/pms/books"
            onClick={(e) => handleLinkClick(e, '/pms/books')}
            className={`flex flex-col items-center justify-center py-2 rounded-lg text-[10px] font-medium transition-colors whitespace-nowrap ${
              inBooks
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-4 h-4 mb-1" />
            <span>Books</span>
          </Link>
        </div>
      </div>

      <div className="w-full px-1.5 flex flex-col gap-1.5">
        {isSuperAdmin && (
          <Link
            to="/account/integrations"
            onClick={(e) => handleLinkClick(e, '/account/integrations')}
            className={`flex flex-col items-center justify-center py-2 rounded-lg text-[10px] font-medium transition-colors whitespace-nowrap ${
              inAccount ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Settings className="w-4 h-4 mb-1" />
            <span>Account</span>
          </Link>
        )}
        <Link
          to="/pms/clients/import"
          onClick={(e) => handleLinkClick(e, '/pms/clients/import')}
          className="flex flex-col items-center justify-center py-2 rounded-lg text-[10px] font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4 mb-1" />
          <span>Imports</span>
        </Link>
      </div>
    </aside>
  );
}
