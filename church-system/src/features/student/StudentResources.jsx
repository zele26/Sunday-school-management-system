'use client';

// src/features/student/StudentResources.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Download,
  ExternalLink,
  BookOpen,
  Eye,
  X,
  Music,
  Maximize2,
  Minimize2,
  ArrowLeft,
  FileText,
  PlayCircle,
  Link2,
  Image as ImageIcon,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, Badge } from '../../components/ui';

const TYPE_ICONS = {
  PDF: '📄',
  Video: '🎬',
  YouTube: '▶️',
  Audio: '🎵',
  Link: '🔗',
  Book: '📚',
  Image: '🖼️',
  Document: '📝',
  Other: '📦',
};

const getYouTubeEmbedUrl = (url) => {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname.startsWith('/embed/')) return url;
      if (u.pathname.startsWith('/shorts/')) {
        const id = u.pathname.split('/')[2];
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }
      const id = u.searchParams.get('v');
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
};

const getGoogleDrivePreviewUrl = (url) => {
  if (!url) return null;
  const fileMatch = String(url).match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
  const openMatch = String(url).match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (openMatch) return `https://drive.google.com/file/d/${openMatch[1]}/preview`;
  const docsMatch = String(url).match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([a-zA-Z0-9_-]+)/);
  if (docsMatch) return `https://docs.google.com/${docsMatch[1]}/d/${docsMatch[2]}/preview`;
  return null;
};

const resolvePublicUrl = (url) => {
  const clean = String(url || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (typeof window !== 'undefined' && clean.startsWith('/')) {
    const origin = window.location.origin || '';
    if (origin && !/localhost|127\.0\.0\.1/i.test(origin)) {
      return `${origin}${clean}`;
    }
  }
  return clean;
};

const isMobileBrowser = () => {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
};

const detectViewerMode = (resource, url) => {
  const cleanUrl = String(url || '').trim();
  const publicUrl = resolvePublicUrl(cleanUrl);
  const pathOnly = cleanUrl.split('?')[0].split('#')[0].toLowerCase();
  const rType = String(resource?.resourceType || '');

  const ytEmbed = getYouTubeEmbedUrl(cleanUrl);
  if (ytEmbed) return { kind: 'youtube', src: ytEmbed };

  const gdrivePreview = getGoogleDrivePreviewUrl(cleanUrl);
  if (gdrivePreview) return { kind: 'iframe', src: gdrivePreview };

  if (rType === 'Image' || /\.(png|jpe?g|gif|webp|svg)$/.test(pathOnly)) {
    return { kind: 'image', src: cleanUrl };
  }
  if (rType === 'Audio' || /\.(mp3|m4a|wav|ogg|aac)$/.test(pathOnly)) {
    return { kind: 'audio', src: cleanUrl };
  }
  if (rType === 'Video' || /\.(mp4|webm|mov|m4v)$/.test(pathOnly)) {
    return { kind: 'video', src: cleanUrl };
  }
  if (/\.(docx?|pptx?|xlsx?)$/.test(pathOnly) && /^https?:\/\//i.test(publicUrl)) {
    return {
      kind: 'iframe',
      src: `https://docs.google.com/gview?url=${encodeURIComponent(publicUrl)}&embedded=true`,
    };
  }
  if (rType === 'PDF' || rType === 'Book' || /\.pdf$/.test(pathOnly)) {
    const isPublicHttp = /^https?:\/\//i.test(publicUrl);
    const isCloudinaryRaw = /res\.cloudinary\.com\/.+\/raw\/upload\//i.test(publicUrl);
    if (isPublicHttp && (isCloudinaryRaw || isMobileBrowser())) {
      return {
        kind: 'pdf',
        src: `https://docs.google.com/gview?url=${encodeURIComponent(publicUrl)}&embedded=true`,
      };
    }
    return { kind: 'pdf', src: cleanUrl };
  }
  return { kind: 'iframe', src: cleanUrl };
};

const StudentResources = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCourseId = searchParams.get('courseId') || '';
  const activeCourseName = searchParams.get('courseName') || '';

  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all'); // 'all' | 'docs' | 'media' | 'links'
  const [scope, setScope] = useState('all'); // 'all' | 'course' | 'grade'
  const [searchTerm, setSearchTerm] = useState('');
  const [viewer, setViewer] = useState(null); // { resource, url, mode }
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    fetchResources();
  }, [activeCourseId]);

  useEffect(() => {
    if (!viewer) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setViewer(null);
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewer]);

  const fetchResources = async () => {
    setLoading(true);
    try {
      const endpoint = activeCourseId
        ? `/api/resources/student/my?courseId=${encodeURIComponent(activeCourseId)}`
        : '/api/resources/student/my';
      const res = await apiFetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        setResources(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const clearCourseFilter = () => {
    setSearchParams({});
  };

  const openInPageViewer = (resource, url) => {
    if (!url) return;
    const mode = detectViewerMode(resource, url);
    setIsExpanded(false);
    setViewer({ resource, url, mode });
  };

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return resources.filter((r) => {
      if (!activeCourseId) {
        const hasCourse = Boolean(r.course?._id || r.course);
        if (scope === 'course' && !hasCourse) return false;
        if (scope === 'grade' && hasCourse) return false;
      }
      if (category === 'docs' && !['PDF', 'Book', 'Document'].includes(r.resourceType)) return false;
      if (category === 'media' && !['Audio', 'Video', 'YouTube', 'Image'].includes(r.resourceType)) return false;
      if (category === 'links' && r.resourceType !== 'Link' && !r.externalLink) return false;
      if (q) {
        const hay = `${r.title || ''} ${r.description || ''} ${r.course?.name || ''} ${r.resourceType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, category, scope, activeCourseId, searchTerm]);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400">
        <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm font-medium">ማቴሪያሎች በመጫን ላይ ናቸው...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-800 dark:text-white tracking-tight">
            {activeCourseId
              ? `📘 ${activeCourseName || resources[0]?.course?.name || 'የኮርስ'} ማቴሪያሎች`
              : '📚 የመማሪያ ማቴሪያሎች'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {activeCourseId
              ? 'ለዚህ ኮርስ ብቻ የተመደቡ የመማሪያ ግብአቶች — ሳይወጡ እዚህው ይመልከቱ'
              : 'ለክፍልዎ የተመደቡ የፒዲኤፍ መጻሕፍት፣ ማስታወሻዎች፣ የድምፅና የቪዲዮ ትምህርቶች — ሳይወጡ እዚህው ይመልከቱ'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeCourseId && (
            <button
              type="button"
              onClick={clearCourseFilter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> ሁሉንም ማቴሪያሎች አሳይ
            </button>
          )}
          <Badge variant="gold" size="sm">
            {resources.length} ማቴሪያሎች
          </Badge>
        </div>
      </div>

      {/* Scope Filter (All vs Course vs General Grade) when not locked to a single course */}
      {!activeCourseId && resources.some((r) => Boolean(r.course?._id || r.course)) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `📚 ሁሉም (${resources.length})` },
            {
              id: 'grade',
              label: `🏫 የክፍል አጠቃላይ (${resources.filter((r) => !(r.course?._id || r.course)).length})`,
            },
            {
              id: 'course',
              label: `📘 በኮርስ የተመደቡ (${resources.filter((r) => Boolean(r.course?._id || r.course)).length})`,
            },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setScope(s.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                scope === s.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {/* Category Filter + Search */}
      {resources.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'ሁሉም' },
              { id: 'docs', label: '📄 መጻሕፍት / PDF' },
              { id: 'media', label: '🎵 ድምፅ / ቪዲዮ' },
              { id: 'links', label: '🔗 ሊንኮች' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  category === c.id
                    ? 'bg-[#1657b8] text-white border-[#1657b8]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ማቴሪያል ፈልግ..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
            />
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <Card variant="default" padding="lg" className="text-center text-slate-400 py-14 space-y-3">
          <BookOpen className="w-10 h-10 mx-auto opacity-40" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {activeCourseId
              ? 'ለዚህ ኮርስ ብቻ የተመደበ ማቴሪያል እስካሁን የለም።'
              : 'ምንም የተመደቡ የመማሪያ ማቴሪያሎች አልተገኙም።'}
          </p>
          {activeCourseId && (
            <button
              type="button"
              onClick={clearCourseFilter}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold cursor-pointer"
            >
              📚 የክፍሉን አጠቃላይ ማቴሪያሎች ይመልከቱ
            </button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((r) => {
            const gradesList = Array.isArray(r.targetGrades) && r.targetGrades.length > 0
              ? r.targetGrades
              : r.targetGrade
              ? [r.targetGrade]
              : [];
            const primaryUrl = r.fileUrl || r.externalLink;
            const rType = r.resourceType || 'PDF';
            const isVideo = rType === 'YouTube' || rType === 'Video';
            const isAudio = rType === 'Audio';
            const isLink = rType === 'Link';
            const isImg = rType === 'Image';

            const theme = isVideo
              ? {
                  bar: 'from-rose-500 to-orange-500',
                  iconBg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400',
                  pill: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
                  Icon: PlayCircle,
                }
              : isAudio
              ? {
                  bar: 'from-emerald-500 to-teal-500',
                  iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
                  pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                  Icon: Music,
                }
              : isLink
              ? {
                  bar: 'from-sky-500 to-blue-600',
                  iconBg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
                  pill: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
                  Icon: Link2,
                }
              : isImg
              ? {
                  bar: 'from-violet-500 to-indigo-500',
                  iconBg: 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400',
                  pill: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
                  Icon: ImageIcon,
                }
              : {
                  bar: 'from-[#1657b8] to-indigo-600',
                  iconBg: 'bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-400',
                  pill: 'bg-blue-50 text-[#1657b8] dark:bg-blue-950/50 dark:text-blue-300',
                  Icon: FileText,
                };

            const TypeIcon = theme.Icon;
            const audienceText =
              r.course?.name
                ? r.course.name
                : r.audience === 'All'
                ? 'ለሁሉም ክፍሎች'
                : gradesList.length > 0
                ? gradesList.length <= 2
                  ? gradesList.map(formatGradeAmharic).join('፣ ')
                  : `${formatGradeAmharic(gradesList[0])} +${gradesList.length - 1}`
                : '';

            return (
              <div
                key={r._id}
                className="group relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                {/* Thin color accent bar */}
                <div className={`h-1 w-full bg-gradient-to-r ${theme.bar}`} />

                <div className="p-5 flex-1 flex flex-col gap-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className={`w-11 h-11 rounded-xl ${theme.iconBg} flex items-center justify-center shrink-0`}>
                      <TypeIcon className="w-5 h-5" />
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${theme.pill}`}>
                      {rType}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-[15px] text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-[#1657b8] dark:group-hover:text-blue-400 transition-colors">
                      {r.title}
                    </h3>
                    {r.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {r.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-auto pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    {audienceText ? (
                      <span className="font-semibold text-slate-600 dark:text-slate-300 truncate">
                        {audienceText}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="shrink-0 text-slate-400">
                      {formatEthiopianDate(r.uploadDate || r.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  {primaryUrl && (
                    <button
                      type="button"
                      onClick={() => openInPageViewer(r, primaryUrl)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>ክፈት</span>
                    </button>
                  )}
                  {r.fileUrl && r.externalLink && (
                    <button
                      type="button"
                      onClick={() => openInPageViewer(r, r.externalLink)}
                      className="inline-flex items-center justify-center p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                      title="ሊንክ ተመልከት"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  )}
                  {r.fileUrl && (
                    <a
                      href={r.fileUrl}
                      download={r.fileName || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#1657b8] hover:border-[#1657b8]/40 transition-colors"
                      title="አውርድ"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-Page Material Viewer Modal (students read/watch/listen without leaving the page) */}
      {viewer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setViewer(null);
              setIsExpanded(false);
            }
          }}
        >
          <div
            className={`bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all ${
              isExpanded
                ? 'w-full h-[96vh] max-w-none'
                : 'w-full max-w-5xl max-h-[92vh]'
            }`}
          >
            {/* Viewer Header */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">
                  {TYPE_ICONS[viewer.resource?.resourceType] || '📄'}
                </span>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base truncate">
                    {viewer.resource?.title}
                  </h3>
                  {viewer.resource?.description && (
                    <p className="text-[11px] text-blue-100 truncate">
                      {viewer.resource.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={viewer.url}
                  download={viewer.resource?.fileName || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors"
                  title="አውርድ / በአዲስ መስኮት ክፈት"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">አውርድ</span>
                </a>
                <button
                  type="button"
                  onClick={() => setIsExpanded((v) => !v)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer hidden sm:inline-flex"
                  title={isExpanded ? 'አሳንስ' : 'ሙሉ ስክሪን'}
                >
                  {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewer(null);
                    setIsExpanded(false);
                  }}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                  aria-label="Close Viewer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Viewer Content Area */}
            <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 flex flex-col">
              {viewer.mode.kind === 'youtube' && (
                <div className="w-full flex-1 flex items-center justify-center p-3 sm:p-5 bg-black">
                  <div className="w-full max-w-4xl aspect-video rounded-xl overflow-hidden shadow-lg">
                    <iframe
                      src={viewer.mode.src}
                      title={viewer.resource?.title || 'YouTube Video'}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}

              {viewer.mode.kind === 'video' && (
                <div className="w-full flex-1 flex items-center justify-center p-3 sm:p-5 bg-black">
                  <video
                    src={viewer.mode.src}
                    controls
                    playsInline
                    className="w-full max-h-[76vh] rounded-xl bg-black"
                  >
                    ቪዲዮውን ማጫወት አልተቻለም።
                  </video>
                </div>
              )}

              {viewer.mode.kind === 'audio' && (
                <div className="w-full flex-1 flex items-center justify-center p-6 sm:p-10">
                  <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-md text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center mx-auto">
                      <Music className="w-8 h-8" />
                    </div>
                    <div>
                      <h4 className="font-bold text-base text-slate-900 dark:text-white">
                        {viewer.resource?.title}
                      </h4>
                      {viewer.resource?.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {viewer.resource.description}
                        </p>
                      )}
                    </div>
                    <audio src={viewer.mode.src} controls className="w-full">
                      ድምፁን ማጫወት አልተቻለም።
                    </audio>
                  </div>
                </div>
              )}

              {viewer.mode.kind === 'image' && (
                <div className="w-full flex-1 flex items-center justify-center p-4">
                  <img
                    src={viewer.mode.src}
                    alt={viewer.resource?.title || 'Material'}
                    className="max-w-full max-h-[78vh] rounded-xl shadow-md object-contain"
                  />
                </div>
              )}

              {(viewer.mode.kind === 'pdf' || viewer.mode.kind === 'iframe') && (
                <div className="w-full flex-1 flex flex-col min-h-[72vh]">
                  <iframe
                    src={viewer.mode.src}
                    title={viewer.resource?.title || 'Material Preview'}
                    className="w-full flex-1 border-0 bg-white min-h-[72vh]"
                  />
                </div>
              )}
            </div>

            {/* Subtle Footer Fallback */}
            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span>📅 {formatEthiopianDate(viewer.resource?.uploadDate || viewer.resource?.createdAt)}</span>
              <a
                href={viewer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#1657b8] dark:text-blue-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" /> ካልታየ በአዲስ መስኮት ክፈት
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentResources;
