import { useState } from 'react';
import {
  Backpack,
  BookOpen,
  CreditCard,
  CupSoda,
  FileText,
  Headphones,
  KeyRound,
  Laptop,
  Package,
  Smartphone,
  Wallet,
  Watch,
} from 'lucide-react';

interface ItemVisualProps {
  imageUrl: string | null | undefined;
  alt: string;
  category: string;
  className?: string;
}

function getCategoryTheme(category: string) {
  switch (category) {
    case 'Mobile phones':
      return {
        Icon: Smartphone,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(59, 130, 246, 0.14), rgba(239, 246, 255, 0.95) 75%)',
        iconBox: 'border-blue-200 bg-white text-blue-700 shadow-sm',
      };
    case 'Laptops':
      return {
        Icon: Laptop,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(30, 64, 175, 0.12), rgba(239, 246, 255, 0.95) 75%)',
        iconBox: 'border-indigo-200 bg-white text-indigo-700 shadow-sm',
      };
    case 'Bags':
      return {
        Icon: Backpack,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(14, 165, 233, 0.14), rgba(240, 249, 255, 0.95) 75%)',
        iconBox: 'border-sky-200 bg-white text-sky-700 shadow-sm',
      };
    case 'Wallets':
      return {
        Icon: Wallet,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(245, 158, 11, 0.12), rgba(255, 251, 235, 0.9) 75%)',
        iconBox: 'border-amber-200 bg-white text-amber-700 shadow-sm',
      };
    case 'ID cards':
      return {
        Icon: CreditCard,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.12), rgba(236, 253, 245, 0.9) 75%)',
        iconBox: 'border-emerald-200 bg-white text-emerald-700 shadow-sm',
      };
    case 'Books':
      return {
        Icon: BookOpen,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(99, 102, 241, 0.12), rgba(238, 242, 255, 0.95) 75%)',
        iconBox: 'border-indigo-200 bg-white text-indigo-700 shadow-sm',
      };
    case 'Keys':
      return {
        Icon: KeyRound,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(245, 158, 11, 0.12), rgba(255, 251, 235, 0.9) 75%)',
        iconBox: 'border-amber-200 bg-white text-amber-700 shadow-sm',
      };
    case 'Watches':
      return {
        Icon: Watch,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(6, 182, 212, 0.12), rgba(236, 254, 255, 0.95) 75%)',
        iconBox: 'border-cyan-200 bg-white text-cyan-700 shadow-sm',
      };
    case 'Earphones':
      return {
        Icon: Headphones,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(20, 184, 166, 0.12), rgba(240, 253, 250, 0.95) 75%)',
        iconBox: 'border-teal-200 bg-white text-teal-700 shadow-sm',
      };
    case 'Water bottles':
      return {
        Icon: CupSoda,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(14, 165, 233, 0.13), rgba(240, 249, 255, 0.95) 75%)',
        iconBox: 'border-sky-200 bg-white text-sky-700 shadow-sm',
      };
    case 'Documents':
      return {
        Icon: FileText,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(59, 130, 246, 0.12), rgba(239, 246, 255, 0.95) 75%)',
        iconBox: 'border-blue-200 bg-white text-blue-700 shadow-sm',
      };
    default:
      return {
        Icon: Package,
        mesh: 'radial-gradient(circle at 50% 35%, rgba(100, 116, 139, 0.12), rgba(248, 250, 252, 0.98) 75%)',
        iconBox: 'border-slate-200 bg-white text-slate-700 shadow-sm',
      };
  }
}

export function ItemVisual({ imageUrl, alt, category, className = '' }: ItemVisualProps) {
  const [failed, setFailed] = useState(false);
  const { Icon, mesh, iconBox } = getCategoryTheme(category);

  if (imageUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      style={{ backgroundImage: mesh }}
      className={`relative flex flex-col items-center justify-center text-slate-600 ${className}`}
      aria-label={alt}
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-xl border ${iconBox}`}
      >
        <Icon className="h-6 w-6 stroke-[1.75]" aria-hidden="true" />
      </div>
      <span className="mt-2.5 text-xs font-medium text-slate-600">{category}</span>
    </div>
  );
}
