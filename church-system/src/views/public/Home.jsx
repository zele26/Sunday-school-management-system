'use client';

// src/views/public/Home.jsx
import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { FadeIn, MotionCard } from '../../components/motion';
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
      {/* 🌟 1. CLEAN, EYE-CATCHING HERO SECTION */}
      <section className="relative pt-10 pb-14 sm:pt-16 sm:pb-20 px-4 bg-gradient-to-b from-[#f1f6ff] via-white to-slate-50 dark:from-[#091533] dark:via-slate-950 dark:to-slate-950 border-b border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
        {/* Soft ambient liturgical glow */}
        <div className="absolute -top-28 left-1/4 w-[420px] h-[300px] bg-blue-500/10 dark:bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-1/4 w-[360px] h-[260px] bg-amber-400/12 dark:bg-amber-500/8 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* LEFT: Clean Typography & Prominent Login CTA */}
            <div className="lg:col-span-6 text-center lg:text-left space-y-5">
              <FadeIn delay={0}>
                <div className="inline-flex items-center justify-center lg:justify-start gap-2.5 max-w-lg mx-auto lg:mx-0">
                  <span className="hidden lg:block w-6 h-0.5 rounded-full bg-amber-500 shrink-0" />
                  <p className="text-[11px] sm:text-xs font-extrabold tracking-wide leading-relaxed text-amber-800 dark:text-amber-400">
                    {isAmharic
                      ? 'ማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኔዓለም አብያተ ክርስቲያን'
                      : 'Mahdere Sibhat Kidist Lideta Lemaryam & Debre Medhanit Medhanealem Churches'}
                  </p>
                </div>
              </FadeIn>

              <FadeIn delay={0.05} className="space-y-3">
                <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.15] text-slate-950 dark:text-white">
                  <span className="text-[#1e3a8a] dark:text-blue-400">
                    {t('sundaySchoolShortTitle', 'ተክለ ሳዊሮስ')}
                  </span>{' '}
                  <span>{t('sundaySchoolLabel', 'ሰንበት ትምህርት ቤት')}</span>
                </h1>

                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-lg mx-auto lg:mx-0 leading-relaxed font-medium">
                  {t(
                    'heroSubtitle',
                    'የኦርቶዶክሳዊት ተዋሕዶ ሃይማኖት ትምህርትና የመንፈሳዊ ዕውቀት ይፋዊ የትምህርት ፖርታል'
                  )}
                </p>
              </FadeIn>

              {/* Action Buttons: Login is clearly primary, Check Status is subtle secondary */}
              <FadeIn delay={0.1} className="pt-2 space-y-3">
                {!isAnyOpen ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 max-w-md mx-auto lg:mx-0">
                    <Link
                      href="/login"
                      className="group sm:flex-[1.3] px-7 py-3.5 rounded-2xl font-black text-sm sm:text-base text-white bg-gradient-to-r from-[#14307a] via-[#1e3a8a] to-[#2563eb] hover:from-[#0f255e] hover:to-[#1d4ed8] active:scale-[0.98] shadow-lg shadow-blue-900/25 hover:shadow-xl ring-1 ring-amber-400/50 transition-all flex items-center justify-center gap-2.5 min-h-[52px]"
                    >
                      <LogIn className="w-4 h-4 text-amber-300 stroke-[2.5]" />
                      <span>{isAmharic ? 'ወደ ፖርታል ይግቡ' : 'Sign In to Portal'}</span>
                      <ArrowRight className="w-4 h-4 text-amber-300 group-hover:translate-x-0.5 transition-transform" />
                    </Link>

                    <Link
                      href="/check-status"
                      className="sm:flex-1 px-5 py-3.5 rounded-2xl font-bold text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-white/90 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 active:scale-[0.98] transition-all flex items-center justify-center gap-2 min-h-[52px]"
                    >
                      <Search className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('checkStatus', 'ሁኔታ ያረጋግጡ')}</span>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3 max-w-md mx-auto lg:mx-0">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <Link
                        href="/login"
                        className="group sm:flex-[1.2] px-6 py-3.5 rounded-2xl font-black text-sm sm:text-base text-white bg-gradient-to-r from-[#14307a] via-[#1e3a8a] to-[#2563eb] hover:from-[#0f255e] hover:to-[#1d4ed8] active:scale-[0.98] shadow-lg shadow-blue-900/25 ring-1 ring-amber-400/50 transition-all flex items-center justify-center gap-2 min-h-[52px]"
                      >
                        <LogIn className="w-4 h-4 text-amber-300 stroke-[2.5]" />
                        <span>{isAmharic ? 'ወደ ፖርታል ይግቡ' : 'Sign In'}</span>
                        <ArrowRight className="w-4 h-4 text-amber-300 group-hover:translate-x-0.5 transition-transform" />
                      </Link>

                      {isRegularOpen && (
                        <Link
                          href="/register-regular"
                          className="sm:flex-1 px-5 py-3.5 rounded-2xl font-black text-xs sm:text-sm text-slate-950 bg-amber-400 hover:bg-amber-300 active:scale-[0.98] shadow-sm transition-all flex items-center justify-center gap-1.5 min-h-[52px]"
                        >
                          <GraduationCap className="w-4 h-4" />
                          <span>{t('regularEnrollBtn', 'የመደበኛ ምዝገባ')}</span>
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isDistanceOpen && (
                        <Link
                          href="/register-distance"
                          className="text-[#1e3a8a] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{t('distanceEnrollBtn', 'የርቀት ተማሪ ምዝገባ')}</span>
                          <span>→</span>
                        </Link>
                      )}
                      {isDistanceOpen && <span className="opacity-40">•</span>}
                      <Link
                        href="/check-status"
                        className="hover:text-slate-800 dark:hover:text-slate-200 hover:underline inline-flex items-center gap-1"
                      >
                        <span>{t('checkStatus', 'ሁኔታ ያረጋግጡ')}</span>
                        <span>→</span>
                      </Link>
                    </div>
                  </div>
                )}
              </FadeIn>
            </div>

            {/* RIGHT: Clean, Unobstructed Framed Church Photo */}
            <FadeIn delay={0.1} className="lg:col-span-6">
              <div className="relative max-w-xl mx-auto lg:max-w-none">
                <div className="relative h-[240px] sm:h-[320px] lg:h-[360px] w-full rounded-3xl overflow-hidden shadow-xl shadow-blue-950/12 border-2 border-white dark:border-slate-800 ring-1 ring-amber-400/35">
                  <Image
                    src="/church-photos/photo4.png"
                    alt="የተክለ ሳዊሮስ ሰንበት ትምህርት ቤት እና ደብረ መድኃኒት መድኃኔዓለም ቤተክርስቲያን"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/20 via-transparent to-transparent pointer-events-none" />
                </div>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* 🌟 2. CORE PILLARS (ራዕይ፣ ተልዕኮ፣ እሴቶች) */}
      <section className="py-12 sm:py-16 max-w-5xl mx-auto px-4">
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
                className="relative overflow-hidden h-full bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs hover:shadow-md hover:border-[#1e3a8a]/40 dark:hover:border-blue-500/40 transition-all text-center group flex flex-col justify-between"
              >
                <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${item.topBar}`} />
                <div>
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-4 ${item.bgLight} ${item.bgDark} group-hover:scale-105 transition-transform shadow-2xs`}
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

      {/* 🌟 3. PHOTO GALLERY BENTO & FOUNDER TRIBUTE */}
      <section className="py-14 sm:py-18 bg-slate-100/70 dark:bg-slate-900/50 border-y border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 space-y-8">
          <div className="text-center space-y-2 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-900 dark:text-amber-300 text-xs font-bold uppercase tracking-wider">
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
            <div className="md:col-span-7 h-[320px] md:h-[420px] rounded-2xl overflow-hidden relative shadow-md group border border-slate-200/80 dark:border-slate-800">
              <Image
                src="/church-photos/photo2.png"
                alt="ቅዳሴና መንፈሳዊ አገልግሎት"
                fill
                sizes="(max-width: 768px) 100vw, 58vw"
                className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 text-white space-y-1">
                <span className="inline-block px-3 py-1 rounded-full bg-amber-500/90 text-slate-950 text-xs font-black shadow-xs">
                  {t('photoLiturgyTitle', 'ቅዳሴና መንፈሳዊ አገልግሎት')}
                </span>
                <p className="text-xs sm:text-sm text-slate-200 font-medium">
                  {t('photoLiturgyDesc', 'ጥንታዊና ሐዋርያዊ የኦርቶዶክስ ተዋሕዶ ቅዳሴና መንፈሳዊ ሥርዓት')}
                </p>
              </div>
            </div>

            <div className="md:col-span-5 flex flex-col gap-4 h-auto md:h-[420px]">
              <div className="h-[190px] md:h-[202px] rounded-2xl overflow-hidden relative shadow-md group border border-slate-200/80 dark:border-slate-800">
                <Image
                  src="/church-photos/photo3.png"
                  alt="የሕፃናትና ወጣቶች ትምህርት"
                  fill
                  sizes="(max-width: 768px) 100vw, 42vw"
                  className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-3.5 left-3.5 right-3.5 text-white">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-600/90 text-white text-xs font-bold shadow-xs">
                    {t('photoChildrenTitle', 'የሕፃናትና ወጣቶች ትምህርት')}
                  </span>
                </div>
              </div>

              <div className="h-[190px] md:h-[202px] rounded-2xl overflow-hidden relative shadow-md group border border-slate-200/80 dark:border-slate-800">
                <Image
                  src="/church-photos/photo1.png"
                  alt="የወጣቶች ኅብረትና ዝማሬ"
                  fill
                  sizes="(max-width: 768px) 100vw, 42vw"
                  className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-3.5 left-3.5 right-3.5 text-white">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-600/90 text-white text-xs font-bold shadow-xs">
                    {t('photoYouthTitle', 'የወጣቶች ኅብረትና ዝማሬ')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Founder Tribute Spotlight Card */}
          <div className="p-4 sm:p-6 rounded-3xl bg-gradient-to-r from-amber-500/10 via-white to-blue-50/30 dark:from-amber-950/30 dark:via-slate-900 dark:to-blue-950/20 border border-amber-400/30 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 justify-between shadow-2xs">
            <div className="flex items-center gap-3.5 sm:gap-4 w-full sm:w-auto">
              <div className="relative w-14 h-18 sm:w-16 sm:h-22 rounded-2xl overflow-hidden shrink-0 border-2 border-amber-400/60 shadow-md bg-slate-950">
                <Image
                  src="/church-photos/founder.jpg"
                  alt="የደብሩና የሰንበት ት/ቤቱ መስራች"
                  fill
                  sizes="(max-width: 640px) 56px, 64px"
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
              className="w-full sm:w-auto text-center shrink-0 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors shadow-xs"
            >
              {isAmharic ? 'ታሪካቸውን ያንብቡ' : 'Read Full History'} →
            </Link>
          </div>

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

      {/* 🌟 4. FAQ */}
      <section className="py-16 max-w-4xl mx-auto px-4">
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

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs">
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
    </div>
  );
};

export default Home;
