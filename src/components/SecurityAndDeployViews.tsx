import React from 'react';
import {
  ShieldCheck,
  Mic,
  Lock,
  HardDrive,
  Terminal,
  Globe,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';

interface ViewProps {
  onBackToStudio: () => void;
  isSecureContext: boolean;
}

export const SecurityView: React.FC<ViewProps> = ({
  onBackToStudio,
  isSecureContext,
}) => {
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Audio xavfsizligi va maxfiylik kafolati
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Barcha audio fayllar va mikrofon signallari faqat brauzeringiz ichida qayta ishlanadi.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-2 border border-slate-700 bg-[#0E1219] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          Studiyaga qaytish
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="border border-slate-800 bg-[#0E1219] p-6">
          <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
            <HardDrive className="h-5 w-5" />
            <h2 className="text-base font-semibold text-slate-100">
              100% brauzer ichidagi tahlil
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            Siz tanlagan MP3, WAV, OGG, M4A yoki FLAC fayllar hech qachon tashqi serverga
            yuklanmaydi. Fayl brauzerning <code className="font-mono-tabular text-cyan-300">URL.createObjectURL</code>{' '}
            xotirasida ochiladi va Web Audio API <code className="font-mono-tabular text-cyan-300">AnalyserNode</code>{' '}
            orqali to‘g‘ridan-to‘g‘ri qurilmangizda tahlil qilinadi.
          </p>
        </div>

        <div className="border border-slate-800 bg-[#0E1219] p-6">
          <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
            <Mic className="h-5 w-5" />
            <h2 className="text-base font-semibold text-slate-100">
              Mikrofon ruxsati va nazorati
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            Mikrofon faqat siz «Mikrofon» tugmasini bosib, brauzer ruxsat oynasini
            tasdiqlaganingizdagina ishga tushadi. Mikrofon ulanganda akustik aks-sado
            (feedback) chiqmasligi uchun ovoz karnayga uzatilmaydi, faqat spektr tahliliga yuboriladi.
            Istalgan vaqtda barcha media oqimlarini (<code className="font-mono-tabular text-cyan-300">track.stop()</code>) to‘xtatishingiz mumkin.
          </p>
        </div>

        <div className="border border-slate-800 bg-[#0E1219] p-6">
          <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
            <Lock className="h-5 w-5" />
            <h2 className="text-base font-semibold text-slate-100">
              HTTPS va Localhost talabi
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            Zamonaviy brauzerlar xavfsizlik standartiga ko‘ra, mikrofon API (<code className="font-mono-tabular text-cyan-300">getUserMedia</code>)
            faqat shifrlangan <strong>HTTPS</strong> ulanishda yoki mahalliy <strong>localhost</strong> muhitida ishlaydi.
          </p>
          <div className="mt-4 border-t border-slate-800 pt-3 text-xs font-mono-tabular">
            Joriy muhit holati:{' '}
            <span className={isSecureContext ? 'text-emerald-400' : 'text-amber-400'}>
              {isSecureContext
                ? 'Xavfsiz kontekst (HTTPS / localhost faol)'
                : 'Xavfsiz bo‘lmagan kontekst — mikrofon uchun HTTPS kerak'}
            </span>
          </div>
        </div>

        <div className="border border-slate-800 bg-[#0E1219] p-6">
          <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
            <ShieldCheck className="h-5 w-5" />
            <h2 className="text-base font-semibold text-slate-100">
              Demo va Haqiqiy Audio farqi
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            Demo rejimida ham soxta animatsiya ishlatilmaydi — sayt ichidagi Web Audio
            sintezatori real vaqtda tovush to‘lqinlarini yaratadi va ular xuddi haqiqiy
            audio fayl kabi <code className="font-mono-tabular text-cyan-300">AnalyserNode</code> orqali tahlil qilinadi.
            Telemetriya satrida joriy manba turi doimo aniq ko‘rsatiladi.
          </p>
        </div>
      </div>
    </div>
  );
};

export const DeployView: React.FC<ViewProps> = ({ onBackToStudio }) => {
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Ishga tushirish va bepul joylashtirish yo‘riqnomasi
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Loyihani kompyuterda ishga tushirish hamda GitHub Pages va Netlify orqali HTTPS hostingga chiqarish.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-2 border border-slate-700 bg-[#0E1219] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          Studiyaga qaytish
        </button>
      </div>

      <div className="space-y-6">
        <div className="border border-slate-800 bg-[#0E1219] p-6">
          <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
            <Terminal className="h-5 w-5" />
            <h2 className="text-base font-semibold text-slate-100">
              1. Mahalliy kompyuterda ishga tushirish (Localhost)
            </h2>
          </div>
          <p className="mb-3 text-sm text-slate-300">
            Node.js (v18+) o‘rnatilgan bo‘lsa, terminalda quyidagi buyruqlarni bajaring:
          </p>
          <pre className="overflow-x-auto border border-slate-800 bg-[#07090D] p-4 text-xs leading-relaxed text-slate-200 font-mono-tabular">
{`npm install
npm run dev
# Brauzerda http://localhost:3000 manzilini oching`}
          </pre>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="border border-slate-800 bg-[#0E1219] p-6">
            <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
              <Globe className="h-5 w-5" />
              <h2 className="text-base font-semibold text-slate-100">
                2. GitHub Pages orqali bepul joylashtirish
              </h2>
            </div>
            <ol className="space-y-2.5 text-sm text-slate-300">
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  Loyihani GitHub repository ga yuklang (<code className="font-mono-tabular text-slate-200">git push</code>).
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  <code className="font-mono-tabular text-slate-200">npm run build</code> buyrug‘i <code className="font-mono-tabular text-slate-200">dist/</code> papkasini yaratadi.
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  GitHub repository &rarr; <strong>Settings &rarr; Pages</strong> bo‘limidan GitHub Actions (Vite static deploy) ni tanlang. Avtomatik HTTPS manzil beriladi.
                </span>
              </li>
            </ol>
          </div>

          <div className="border border-slate-800 bg-[#0E1219] p-6">
            <div className="mb-3 flex items-center gap-2.5 text-cyan-400">
              <Globe className="h-5 w-5" />
              <h2 className="text-base font-semibold text-slate-100">
                3. Netlify orqali bepul joylashtirish
              </h2>
            </div>
            <ol className="space-y-2.5 text-sm text-slate-300">
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  <strong>app.netlify.com</strong> saytiga kiring va GitHub repository ni ulang (yoki <code className="font-mono-tabular text-slate-200">dist/</code> papkasini drag &amp; drop qiling).
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  Build command: <code className="font-mono-tabular text-slate-200">npm run build</code>
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span>
                  Publish directory: <code className="font-mono-tabular text-slate-200">dist</code>. Netlify darhol bepul SSL (HTTPS) bilan saytni ishga tushiradi.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
