'use client';

// src/views/public/Home.jsx
import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { FadeIn, StaggerContainer, StaggerItem, MotionCard } from '../../components/motion';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '../../components/ui';
import { useRegistrationStatus } from '../../hooks/queries';
import { useLanguage } from '../../hooks/useLanguage';
import {
  Eye,
  Target,
  Award,
  ArrowRight,
  Sparkles,
  GraduationCap,
  Camera,
  LogIn,
  Search,
  BookOpen,
  ClipboardCheck,
  QrCode,
  Send,
  ShieldCheck,
  CheckCircle2,
  Users,
} from 'lucide-react';

const Home = () => {
  const [activeTab, setActiveTab] = useState('vision');
  const { data: regStatus } = useRegistrationStatus();
  const { t, isAmharic } = useLanguage();

  const isMasterOpen = regStatus?.isRegistrationOpen !== false;
  const isRegularOpen = isMasterOpen && regStatus?.isRegularOpen !== false;
  const isDistanceOpen = isMasterOpen && regStatus?.isDistanceOpen !== false;
  const isAnyOpen = isRegularOpen || isDistanceOpen;
  const academicYear = regStatus?.academicYear || (isAmharic ? '2018 ዓ.ም' : '2025/26');

  const portalHighlights = [
    {
      icon: BookOpen,
      title: isAmharic ? 'ዲጂታል ማቴሪያሎችና ኮርሶች' : 'Courses & Study Library',
      desc: isAmharic
        ? 'መጻሕፍት፣ PDF ማስታወሻዎች፣ የድምፅ መዝሙራትና የክፍል ኮርሶች በቀጥታ በፖርታሉ ውስጥ።'
        : 'Read PDF books, class notes, audio mezmurs, and course lessons directly inside the portal.',
      accent: 'from-blue-600 to-indigo-600',
      softBg: 'bg-blue-50 dark:bg-blue-950/50 text-[#1e3a8a] dark:text-blue-300',
    },
    {
      icon: ClipboardCheck,
      title: isAmharic ? 'ዘመናዊ ኦንላይን ፈተናዎች' : 'Smart Online Exams',
      desc: isAmharic
        ? 'ራስ-ሰር መልስ መያዣ (Auto-save)፣ ሰዓት ቆጣሪ እና ፈጣን ውጤት ከማብራሪያ ጋር።'
        : 'Timed online exams with automatic draft saving, instant scores, and answer explanations.',
      accent: 'from-amber-500 to-orange-500',
      softBg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
    },
    {
      icon: QrCode,
      title: isAmharic ? 'ፈጣን የQR ተገኝነትና ክትትል' : 'Instant QR Attendance',
      desc: isAmharic
        ? 'በዲጂታል QR መታወቂያ ፈጣን የክፍል ክትትል፣ ወርሃዊ ሪፖርት እና የወላጅ ክትትል።'
        : 'One-scan QR badge check-in with real-time attendance logs and monthly progress summaries.',
      accent: 'from-emerald-500 to-teal-600',
      softBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300',
    },
    {
      icon: Send,
      title: isAmharic ? 'የቴሌግራም AI ቦትና ሰርተፊኬት' : 'Telegram AI Bot & Diplomas',
      desc: isAmharic
        ? 'ሳምንታዊ የAI ልምምድ ፈተናዎች፣ መንፈሳዊ AI ረዳት እና በQR የሚረጋገጥ ሰርተፊኬት።'
        : 'Practice quizzes, 24/7 spiritual AI study helper on Telegram, and QR-verified certificates.',
      accent: 'from-sky-500 to-blue-600',
      softBg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300',
    },
  ];

  const visionMissionValues = [
    {
      id: 'vision',
      label: t('vision', 'ራዕይ'),
      title: t('visionTitle', 'የሰንበት ት/ቤቱ ራዕይ'),
      icon: Eye,
      topBar: 'from-[#1e3a8a] to-blue-500',
      bgLight: 'bg-blue-50 text-[#1e3a8a]',
      bgDark: 'dark:bg-blue-950/60 dark:text-blue-300',
      borderActive: 'border-[#1e3a8a] dark:border-blue-500',
      description: t(
        'visionDesc',
        'በኦርቶዶክሳዊት ተዋሕዶ ሃይማኖቱ የጸና፣ በምግባሩ የቀና፣ መንፈሳዊና ዘመናዊ ዕውቀትን አቀናጅቶ ለሀገርና ለቤተክርስቲያን የሚጠቅም ትውልድ ማፍራት።'
      ),
    },
    {
      id: 'mission',
      label: t('mission', 'ተልዕኮ'),
      title: t('missionTitle', 'የሰንበት ት/ቤቱ ተልዕኮ'),
      icon: Target,
      topBar: 'from-amber-400 to-orange-500',
      bgLight: 'bg-amber-50 text-amber-800',
      bgDark: 'dark:bg-amber-950/60 dark:text-amber-300',
      borderActive: 'border-amber-400 dark:border-amber-500',
      description: t(
        'missionDesc',
        'ጥራት ያለው ሃይማኖታዊ ትምህርት በዘመናዊ ቴክኖሎጂ ታግዞ ማዳረስ፤ ወጣቶችንና ሕፃናትን በሥርዓተ ቤተክርስቲያን አሳድጎ ለመንፈሳዊ አገልግሎት ማዘጋጀት።'
      ),
    },
    {
      id: 'values',
      label: t('values', 'እሴቶች'),
      title: t('valuesTitle', 'የሰንበት ት/ቤቱ እሴቶች'),
      icon: Award,
      topBar: 'from-emerald-500 to-teal-500',
      bgLight: 'bg-emerald-50 text-emerald-800',
      bgDark: 'dark:bg-emerald-950/60 dark:text-emerald-300',
      borderActive: 'border-emerald-500 dark:border-emerald-400',
      description: t(
        'valuesDesc',
        'ቅድስና፣ ትጋት፣ ፍቅር፣ ታማኝነት፣ ወንድማማችነት እና ለቤተክርስቲያን ቀኖናና ትውፊት ጥብቅ ተገዢነት።'
      ),
    },
  ];

  const activeContent =
    visionMissionValues.find((item) => item.id === activeTab) || visionMissionValues[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans antialiased text-slate-800 dark:text-slate-200 selection:bg-[var(--brand-gold)] selection:text-slate-950 overflow-x-hidden">
      {/* 🌟 1. FLAGSHIP HERO SECTION — Prominent Login CTA & Reverent Visual Craft */}
      <section className="relative pt-8 pb-14 sm:pt-12 sm:pb-20 lg:pt-16 lg:pb-24 px-4 bg-gradient-to-br from-[#eef4ff] via-white to-amber-50/40 dark:from-[#08132d] dark:via-slate-950 dark:to-[#13192b] border-b border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
        {/* Decorative atmospheric lighting & subtle sacred dot-grid */}
        <div
          className="absolute inset-0 opacity-[0.35] dark:opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(30, 58, 138, 0.22) 1px, transparent 0)',
            backgroundSize: '26px 26px',
          }}
        />
        <div className="absolute -top-24 -left-24 w-[420px] h-[420px] bg-blue-600/12 dark:bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 right-0 w-[440px] h-[360px] bg-amber-400/18 dark:bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* LEFT COLUMN: Typography + Dominant Login CTA + Quick Value Pills */}
            <div className="lg:col-span-7 text-center lg:text-left space-y-5 sm:space-y-6">
              {/* Heritage Crest Badge */}
              <FadeIn delay={0}>
                <div className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/90 border border-blue-200/80 dark:border-blue-800/70 shadow-sm backdrop-blur-md">
                  <div className="relative w-7 h-7 rounded-full overflow-hidden ring-2 ring-amber-400/60 bg-white shrink-0">
                    <Image
                      src="/church-logo.png"
                      alt="ተክለ ሳዊሮስ ዓርማ"
                      fill
                      sizes="28px"
                      className="object-contain p-0.5"
                    />
                  </div>
                  <span className="text-[11px] sm:text-xs font-extrabold text-[#1e3a8a] dark:text-blue-300 tracking-wide">
                    {isAmharic
                      ? `ደብረ መድኃኒት መድኃኔዓለም • ${academicYear}`
                      : `Debre Medhanit Medhanealem • ${academicYear}`}
                  </span>
                </div>
              </FadeIn>

              {/* Hero Title */}
              <FadeIn delay={0.05} className="space-y-3">
                <h1 className="text-3xl sm:text-5xl xl:text-[3.5rem] font-black tracking-tight leading-[1.12] text-slate-950 dark:text-white">
                  <span className="bg-gradient-to-r from-[#0f2b6d] via-[#1e3a8a] to-[#2563eb] dark:from-blue-300 dark:via-blue-400 dark:to-amber-300 bg-clip-text text-transparent">
                    {t('sundaySchoolShortTitle', 'ተክለ ሳዊሮስ')}
                  </span>{' '}
                  <span className="relative inline-block">
                    <span>{t('sundaySchoolLabel', 'ሰንበት ትምህርት ቤት')}</span>
                    <span className="block h-1.5 w-2/3 mx-auto lg:mx-0 mt-1.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-transparent" />
                  </span>
                </h1>

                <p className="text-sm sm:text-base md:text-lg text-slate-600 dark:text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed font-medium">
                  {t(
                    'heroSubtitle',
                    'የኦርቶዶክሳዊት ተዋሕዶ ሃይማኖት ትምህርትና የመንፈሳዊ ዕውቀት ይፋዊ የትምህርት ፖርታል — ኮርሶች፣ ዲጂታል ማቴሪያሎች፣ ኦንላይን ፈተናዎችና የክፍል ክትትል በአንድ ቦታ።'
                  )}
                </p>
              </FadeIn>

              {/* PRIMARY ACTION AREA: Login is unmistakably #1, Check Status is clean secondary */}
              <FadeIn delay={0.1} className="space-y-3.5 pt-1">
                {!isAnyOpen ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 max-w-xl mx-auto lg:mx-0">
                    {/* #1 DOMINANT CTA: Sign In to Portal */}
                    <Link
                      href="/login"
                      className="group relative overflow-hidden sm:flex-[1.35] px-7 py-4 rounded-2xl font-black text-sm sm:text-base text-white bg-gradient-to-r from-[#0f2b6d] via-[#1e3a8a] to-[#1d4ed8] hover:from-[#0c2257] hover:to-[#1e40af] active:scale-[0.98] shadow-xl shadow-blue-900/25 hover:shadow-2xl hover:shadow-blue-900/35 ring-2 ring-amber-400/50 transition-all flex items-center justify-center gap-3 min-h-[56px]"
                    >
                      <span className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                        <LogIn className="w-4 h-4 stroke-[2.5]" />
                      </span>
                      <span className="tracking-tight">
                        {isAmharic ? 'ወደ ፖርታል ይግቡ' : 'Sign In to Portal'}
                      </span>
                      <ArrowRight className="w-4 h-4 text-amber-300 group-hover:translate-x-1 transition-transform" />
                    </Link>

                    {/* Secondary Understated CTA: Check Status */}
                    <Link
                      href="/check-status"
                      className="sm:flex-1 px-5 py-3.5 rounded-2xl font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-200 bg-white/85 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300/90 dark:border-slate-700 active:scale-[0.98] shadow-xs transition-all flex items-center justify-center gap-2 min-h-[52px]"
                    >
                      <Search className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>{t('checkStatus', 'ሁኔታ ያረጋግጡ')}</span>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3 max-w-xl mx-auto lg:mx-0">
                    {/* Prominent Login CTA always visible at top */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <Link
                        href="/login"
                        className="group sm:flex-[1.2] px-6 py-4 rounded-2xl font-black text-sm sm:text-base text-white bg-gradient-to-r from-[#0f2b6d] via-[#1e3a8a] to-[#1d4ed8] hover:from-[#0c2257] hover:to-[#1e40af] active:scale-[0.98] shadow-xl shadow-blue-900/25 hover:shadow-2xl ring-2 ring-amber-400/50 transition-all flex items-center justify-center gap-2.5 min-h-[54px]"
                      >
                        <span className="w-7 h-7 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center">
                          <LogIn className="w-4 h-4 stroke-[2.5]" />
                        </span>
                        <span>{isAmharic ? 'ወደ ፖርታል ይግቡ' : 'Sign In to Portal'}</span>
                        <ArrowRight className="w-4 h-4 text-amber-300 group-hover:translate-x-1 transition-transform" />
                      </Link>

                      {isRegularOpen && (
                        <Link
                          href="/register-regular"
                          className="sm:flex-1 px-5 py-3.5 rounded-2xl font-black text-xs sm:text-sm text-slate-950 bg-amber-400 hover:bg-amber-300 active:scale-[0.98] shadow-md shadow-amber-500/20 border border-amber-500/50 transition-all flex items-center justify-center gap-2 min-h-[54px]"
                        >
                          <GraduationCap className="w-4 h-4" />
                          <span>{t('regularEnrollBtn', 'የመደበኛ ምዝገባ')}</span>
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
                      {isDistanceOpen && (
                        <Link
                          href="/register-distance"
                          className="px-4 py-2 rounded-xl font-bold text-xs text-[#1e3a8a] dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 transition-all inline-flex items-center gap-1.5"
                        >
                          <span>{t('distanceEnrollBtn', 'የርቀት ተማሪ ምዝገባ')}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                      <Link
                        href="/check-status"
                        className="px-4 py-2 rounded-xl font-semibold text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-all inline-flex items-center gap-1.5"
                      >
                        <Search className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>{t('checkStatus', 'ሁኔታ ያረጋግጡ')}</span>
                      </Link>
                    </div>
                  </div>
                )}

                {/* Helpful Role Hint (replaces duplicate Check Status link) */}
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    {isAmharic
                      ? 'ለተማሪዎች፣ ለመምህራን እና ለአስተዳዳሪዎች'
                      : 'For Students, Teachers & Administrators'}
                  </span>
                  <span className="hidden sm:inline opacity-35">•</span>
                  <Link
                    href="/verify-certificate"
                    className="inline-flex items-center gap-1 text-[#1e3a8a] dark:text-blue-400 hover:underline"
                  >
                    <span>{isAmharic ? 'ሰርተፊኬት ያረጋግጡ' : 'Verify Certificate'}</span>
                    <span>→</span>
                  </Link>
                </div>
              </FadeIn>

              {/* Compact Trust & Program Strip */}
              <FadeIn delay={0.15}>
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-2 max-w-xl mx-auto lg:mx-0">
                  <div className="p-3 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 shadow-2xs backdrop-blur-sm text-center lg:text-left">
                    <p className="text-base sm:text-lg font-black text-[#1e3a8a] dark:text-blue-400 leading-none">
                      {isAmharic ? '1ኛ–12ኛ' : 'Gr. 1–12'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                      {isAmharic ? 'መደበኛና የርቀት' : 'Regular & Distance'}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 shadow-2xs backdrop-blur-sm text-center lg:text-left">
                    <p className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400 leading-none">
                      {isAmharic ? '1957 ዓ.ም' : 'Est. 1957'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                      {isAmharic ? 'ጥንታዊ መንፈሳዊ ቅርስ' : 'Orthodox Heritage'}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 shadow-2xs backdrop-blur-sm text-center lg:text-left">
                    <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 leading-none">
                      24/7 AI
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                      {isAmharic ? 'ፖርታልና ቴሌግራም' : 'Portal & Telegram'}
                    </p>
                  </div>
                </div>
              </FadeIn>
            </div>

            {/* RIGHT COLUMN: Framed Church & Graduates Hero Visual Showcase */}
            <FadeIn delay={0.12} className="lg:col-span-5">
              <div className="relative max-w-lg mx-auto lg:max-w-none">
                {/* Golden ambient frame behind card */}
                <div className="absolute -inset-2 rounded-[2rem] bg-gradient-to-tr from-[#1e3a8a]/25 via-amber-400/30 to-blue-500/20 blur-xl opacity-80 pointer-events-none" />

                <div className="relative rounded-[1.75rem] overflow-hidden border-2 border-white/90 dark:border-slate-800 shadow-2xl shadow-blue-950/15 bg-slate-900 group">
                  <div className="relative h-[270px] sm:h-[340px] lg:h-[400px] w-full">
                    <Image
                      src="/church-photos/photo4.png"
                      alt="የተክለ ሳዊሮስ ሰንበት ትምህርት ቤት እና ደብረ መድኃኒት መድኃኔዓለም ቤተክርስቲያን"
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-cover object-center group-hover:scale-[1.03] transition-transform duration-700"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#091633]/90 via-[#091633]/25 to-black/15" />

                    {/* Top Floating Heritage Pill */}
                    <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/20 text-white text-[11px] font-bold">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>
                          {isAmharic ? 'ይፋዊ የትምህርት ፖርታል' : 'Official Education Portal'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/90 text-white text-[10px] font-black shadow-sm">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{isAmharic ? 'ንቁ' : 'Live'}</span>
                      </span>
                    </div>

                    {/* Bottom Frosted Portal Overlay */}
                    <div className="absolute bottom-3.5 left-3.5 right-3.5 p-3.5 sm:p-4 rounded-2xl bg-slate-950/65 backdrop-blur-md border border-white/15 text-white space-y-2.5">
                      <div className="flex items-center gap-3">
                        <div className="relative w-10 h-10 rounded-xl bg-white p-1 shrink-0 shadow-md">
                          <Image
                            src="/church-logo.png"
                            alt="Logo"
                            fill
                            sizes="40px"
                            className="object-contain p-0.5"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black text-white truncate">
                            {isAmharic
                              ? 'ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት'
                              : 'Teklesawiros Sunday School'}
                          </p>
                          <p className="text-[11px] text-amber-300/95 font-semibold truncate">
                            {isAmharic
                              ? 'በሃይማኖት የጸና፣ በዕውቀት የበለጸገ ትውልድ'
                              : 'Faithful in Orthodoxy, Growing in Wisdom'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="px-2.5 py-1 rounded-lg bg-white/12 border border-white/15 text-[10px] font-bold text-blue-100">
                          📚 {isAmharic ? 'ዲጂታል ቤተ-መጻሕፍት' : 'Digital Library'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-white/12 border border-white/15 text-[10px] font-bold text-amber-200">
                          📝 {isAmharic ? 'ኦንላይን ፈተና' : 'Online Exams'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-white/12 border border-white/15 text-[10px] font-bold text-emerald-200">
                          📱 {isAmharic ? 'QR ተገኝነት' : 'QR Attendance'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* 🌟 2. DIGITAL PORTAL HIGHLIGHTS — Showcases why students love signing in */}
      <section className="py-12 sm:py-16 max-w-6xl mx-auto px-4">
        <FadeIn className="text-center space-y-2 mb-8 sm:mb-10 max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 text-[#1e3a8a] dark:text-blue-300 text-xs font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>{isAmharic ? 'ዘመናዊ የትምህርት አገልግሎቶች' : 'Smart Portal Features'}</span>
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {isAmharic ? 'በፖርታሉ ውስጥ ሁሉም ነገር በቀላሉ' : 'Everything You Need in One Portal'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {isAmharic
              ? 'በመለያዎ በመግባት የክፍልዎን ትምህርቶች፣ ማቴሪያሎች፣ ፈተናዎችና የተገኝነት ሪፖርት በቀጥታ ይከታተሉ'
              : 'Sign in with your account to access your class courses, study resources, exams, and attendance.'}
          </p>
        </FadeIn>

        <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {portalHighlights.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <StaggerItem key={idx}>
                <MotionCard className="h-full relative overflow-hidden bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs hover:shadow-lg hover:border-[#1e3a8a]/35 dark:hover:border-blue-500/40 transition-all group">
                  <div
                    className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${feat.accent} opacity-80 group-hover:opacity-100 transition-opacity`}
                  />
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${feat.softBg} group-hover:scale-105 transition-transform shadow-2xs`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white mb-1.5">
                    {feat.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {feat.desc}
                  </p>
                </MotionCard>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      </section>

      {/* 🌟 3. CORE PILLARS (ራዕይ፣ ተልዕኮ፣ እሴቶች) */}
      <section className="py-10 sm:py-14 max-w-5xl mx-auto px-4">
        {/* Mobile Tabbed Switcher */}
        <div className="md:hidden space-y-4">
          <div className="flex items-center justify-center p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            {visionMissionValues.map((item) => {
              const isActive = activeTab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 relative select-none min-h-[44px] cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-slate-800 text-[#1e3a8a] dark:text-white shadow-sm border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeContent.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className={`p-6 rounded-2xl bg-white dark:bg-slate-900 border-2 ${activeContent.borderActive} shadow-sm text-center space-y-3`}
            >
              <div
                className={`w-12 h-12 rounded-xl mx-auto flex items-center justify-center ${activeContent.bgLight} ${activeContent.bgDark} shadow-2xs`}
              >
                {React.createElement(activeContent.icon, { className: 'w-6 h-6' })}
              </div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                {activeContent.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeContent.description}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Desktop 3-Card Layout */}
        <div className="hidden md:grid md:grid-cols-3 gap-5">
          {visionMissionValues.map((item) => {
            const Icon = item.icon;
            return (
              <MotionCard
                key={item.id}
                className="relative overflow-hidden h-full bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-lg hover:border-[#1e3a8a]/40 dark:hover:border-blue-500/40 transition-all text-center group flex flex-col justify-between"
              >
                <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${item.topBar}`} />
                <div>
                  <div
                    className={`w-13 h-13 rounded-2xl flex items-center justify-center mx-auto mb-4 ${item.bgLight} ${item.bgDark} group-hover:scale-105 transition-transform shadow-2xs`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-black mb-2 text-slate-900 dark:text-white">
                    {item.label}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-xs sm:text-sm font-normal">
                    {item.description}
                  </p>
                </div>
              </MotionCard>
            );
          })}
        </div>
      </section>

      {/* 🌟 4. ASYMMETRIC 3-PHOTO BENTO COLLAGE & FOUNDER TRIBUTE */}
      <section className="py-14 sm:py-18 bg-slate-100/70 dark:bg-slate-900/50 border-y border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 space-y-8">
          <div className="text-center space-y-2 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-900 dark:text-amber-300 text-xs font-bold uppercase tracking-wider">
              <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{t('photoGalleryBadge', 'የፎቶ ማህደር')}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('galleryAtmosphereTitle', 'የሰንበት ትምህርት ቤታችን ድባብ')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {t('galleryAtmosphereDesc', 'መንፈሳዊ ትውፊት፣ የልጆች ትምህርትና የወጣቶች ኅብረት')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 max-w-6xl mx-auto">
            {/* Left Featured Slot */}
            <div className="md:col-span-7 h-[320px] md:h-[420px] rounded-3xl overflow-hidden relative shadow-lg group border border-slate-200/80 dark:border-slate-800">
              <Image
                src="/church-photos/photo2.png"
                alt="ቅዳሴና መንፈሳዊ አገልግሎት"
                fill
                sizes="(max-width: 768px) 100vw, 58vw"
                className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-white space-y-1.5">
                <span className="inline-block px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-xs">
                  {t('photoLiturgyTitle', 'ቅዳሴና መንፈሳዊ አገልግሎት')}
                </span>
                <p className="text-xs sm:text-sm text-slate-100 font-medium">
                  {t('photoLiturgyDesc', 'ጥንታዊና ሐዋርያዊ የኦርቶዶክስ ተዋሕዶ ቅዳሴና መንፈሳዊ ሥርዓት')}
                </p>
              </div>
            </div>

            {/* Right Stacked Slots */}
            <div className="md:col-span-5 flex flex-col gap-4 h-auto md:h-[420px]">
              <div className="h-[190px] md:h-[202px] rounded-3xl overflow-hidden relative shadow-lg group border border-slate-200/80 dark:border-slate-800">
                <Image
                  src="/church-photos/photo3.png"
                  alt="የሕፃናትና ወጣቶች ትምህርት"
                  fill
                  sizes="(max-width: 768px) 100vw, 42vw"
                  className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <span className="inline-block px-3 py-1 rounded-full bg-blue-600/95 text-white text-xs font-bold shadow-xs">
                    {t('photoChildrenTitle', 'የሕፃናትና ወጣቶች ትምህርት')}
                  </span>
                </div>
              </div>

              <div className="h-[190px] md:h-[202px] rounded-3xl overflow-hidden relative shadow-lg group border border-slate-200/80 dark:border-slate-800">
                <Image
                  src="/church-photos/photo1.png"
                  alt="የወጣቶች ኅብረትና ዝማሬ"
                  fill
                  sizes="(max-width: 768px) 100vw, 42vw"
                  className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <span className="inline-block px-3 py-1 rounded-full bg-emerald-600/95 text-white text-xs font-bold shadow-xs">
                    {t('photoYouthTitle', 'የወጣቶች ኅብረትና ዝማሬ')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Founder Tribute Spotlight Card */}
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-amber-500/12 via-white to-blue-50/50 dark:from-amber-950/35 dark:via-slate-900 dark:to-blue-950/25 border border-amber-400/40 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 justify-between shadow-sm">
            <div className="flex items-center gap-4 w-full sm:w-auto">
              <div className="relative w-16 h-20 sm:w-18 sm:h-22 rounded-2xl overflow-hidden shrink-0 border-2 border-amber-400/70 shadow-md bg-slate-950">
                <Image
                  src="/church-photos/founder.jpg"
                  alt="የደብሩና የሰንበት ት/ቤቱ መስራች"
                  fill
                  sizes="(max-width: 640px) 64px, 72px"
                  className="object-cover"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[10px] sm:text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>
                    {isAmharic
                      ? 'የደብሩና የሰንበት ት/ቤቱ መስራች'
                      : 'Church & Sunday School Founder'}
                  </span>
                </span>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-tight">
                  {isAmharic ? 'ታሪካዊ አሻራና ባለውለታ' : 'Spiritual Heritage & Patron'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {isAmharic
                    ? 'ቤተክርስቲያኑን በጽናት ያነጹና ሰንበት ትምህርት ቤቱ በስማቸው የተሰየመላቸው ታላቅ አባት።'
                    : 'The revered builder who built the church and under whose name our Sunday School serves.'}
                </p>
              </div>
            </div>
            <Link
              href="/about"
              className="w-full sm:w-auto text-center shrink-0 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-colors shadow-xs"
            >
              {isAmharic ? 'ታሪካቸውን ያንብቡ' : 'Read Full History'} →
            </Link>
          </div>

          {/* Telegram Gallery Link */}
          <div className="text-center pt-1">
            <a
              href="https://web.telegram.org/k/#@teklesawirossundayschool"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#1e3a8a] dark:text-blue-400 hover:underline py-1"
            >
              <span>
                {t('viewMorePhotosTelegram', 'ተጨማሪ የክንውን ፎቶዎችን በቴሌግራም ቻናላችን ይመልከቱ')}
              </span>
              <span>→</span>
            </a>
          </div>
        </div>
      </section>

      {/* 🌟 5. FAQ SECTION */}
      <section className="py-14 sm:py-16 max-w-4xl mx-auto px-4">
        <FadeIn>
          <div className="text-center space-y-2.5 mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1e3a8a] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-1.5 rounded-full border border-blue-200 dark:border-blue-800">
              {t('faqBadge', 'ጥያቄና መልስ')}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('faqTitle', 'ተደጋግመው የሚጠየቁ ጥያቄዎች')}
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm max-w-lg mx-auto">
              {t('faqSubtitle', 'ስለ ሰንበት ትምህርት ቤታችን የምዝገባና የትምህርት አሰጣጥ ሂደት አጫጭር ማብራሪያዎች')}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs">
            <Accordion type="single" collapsible className="w-full space-y-1">
              <AccordionItem value="item-1">
                <AccordionTrigger>
                  {t('faq1Q', 'የመደበኛና የርቀት ትምህርት ልዩነቱ ምንድን ነው?')}
                </AccordionTrigger>
                <AccordionContent>
                  {t(
                    'faq1A',
                    'የመደበኛ ትምህርት በቤተክርስቲያን ቅጥር ግቢ በአካል በክፍል ውስጥ ቅዳሜና እሑድ ወይም በማታ የሚሰጥ ሲሆን፤ የርቀት ትምህርት ደግሞ በየትኛውም ቦታ ሆነው በድረ-ገጻችን ፖርታል በቪዲዮና በንባብ የሚማሩበት ዘመናዊ የኦንላይን መርሃ ግብር ነው።'
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="item-2">
                <AccordionTrigger>
                  {t('faq2Q', 'የምዝገባ መስፈርቶች ምንድን ናቸው?')}
                </AccordionTrigger>
                <AccordionContent>
                  {t(
                    'faq2A',
                    'ዕድሜያቸው ከ 14 ዓመት በላይ የሆነ ማንኛውም የኦርቶዶክስ ተዋሕዶ አማኝ መመዝገብ ይችላል። ለመደበኛ ተማሪዎች ከ7ኛ እስከ 12ኛ ክፍል ባሉት ደረጃዎች መመደብ ሲቻል፣ ለርቀት ተማሪዎች ደግሞ ደረጃ በደረጃ የሚጠናቀቁ የኮርስ ሞጁሎች ተዘጋጅተዋል።'
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="item-3">
                <AccordionTrigger>
                  {t('faq3Q', 'የትምህርት ማስረጃ ወይም የምስክር ወረቀት ይሰጣል?')}
                </AccordionTrigger>
                <AccordionContent>
                  {t(
                    'faq3A',
                    'አዎ፤ ሁሉንም አስፈላጊ ኮርሶች እና ምዘናዎች 100% አጠናቅቀው ሲያልፉ በሲስተሙ በቀጥታ በQR ኮድ የሚረጋገጥ ዲጂታልና የታተመ ይፋዊ የዲፕሎማ ምስክር ወረቀት ይሰጣል።'
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="item-4">
                <AccordionTrigger>
                  {t('faq4Q', 'የምዝገባ ክፍያዎችን እንዴት መክፈል ይቻላል?')}
                </AccordionTrigger>
                <AccordionContent>
                  {t(
                    'faq4A',
                    'በተዘጋጁት የባንክ ሂሳቦች ወይም በኦንላይን የክፍያ አማራጮች ከፍለው ደረሰኝዎን በምዝገባ ቅጹ ላይ በማያያዝ በቀላሉ ማጠናቀቅ ይችላሉ።'
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </FadeIn>
      </section>

      {/* 🌟 6. CLOSING ROYAL-BLUE & GOLD PORTAL CALLOUT */}
      <section className="pb-16 sm:pb-20 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0c2257] via-[#1e3a8a] to-[#1657b8] p-7 sm:p-10 md:p-12 text-white shadow-2xl shadow-blue-950/25 border border-blue-400/25">
            <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-blue-300/15 blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
              <div className="space-y-2 max-w-xl">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 border border-white/20 text-amber-300 text-[11px] font-black uppercase tracking-wider">
                  <Users className="w-3.5 h-3.5" />
                  <span>{isAmharic ? 'የተማሪዎችና መምህራን ፖርታል' : 'Student & Teacher Portal'}</span>
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                  {isAmharic
                    ? 'ወደ ዲጂታል ፖርታልዎ ገብተው ትምህርትዎን ይቀጥሉ'
                    : 'Ready to Continue Your Spiritual Journey?'}
                </h2>
                <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                  {isAmharic
                    ? 'ኮርሶችዎን፣ የተጫኑ ማቴሪያሎችን፣ ኦንላይን ፈተናዎችንና የተገኝነት ሪፖርትዎን በአንድ ቦታ ያግኙ።'
                    : 'Access your classes, uploaded study materials, online exams, and attendance records anytime.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto shrink-0">
                <Link
                  href="/login"
                  className="px-7 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 min-h-[50px]"
                >
                  <LogIn className="w-4 h-4 stroke-[2.5]" />
                  <span>{isAmharic ? 'ወደ ፖርታል ይግቡ' : 'Sign In Now'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/check-status"
                  className="px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 min-h-[50px]"
                >
                  <Search className="w-4 h-4 text-amber-300" />
                  <span>{t('checkStatus', 'ሁኔታ ያረጋግጡ')}</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
