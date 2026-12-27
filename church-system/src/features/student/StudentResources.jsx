'use client';

// src/features/student/StudentResources.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { Search, Download, ExternalLink, BookOpen } from 'lucide-react';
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

const StudentResources = () => {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all'); // 'all' | 'docs' | 'media' | 'links'
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchResources();
  }, []);

  const fetchResources = async () => {
    try {
      const res = await apiFetch('/api/resources/student/my');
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

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return resources.filter((r) => {
      if (category === 'docs' && !['PDF', 'Book', 'Document'].includes(r.resourceType)) return false;
      if (category === 'media' && !['Audio', 'Video', 'YouTube', 'Image'].includes(r.resourceType)) return false;
      if (category === 'links' && r.resourceType !== 'Link' && !r.externalLink) return false;
      if (q) {
        const hay = `${r.title || ''} ${r.description || ''} ${r.course?.name || ''} ${r.resourceType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, category, searchTerm]);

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
            📚 የመማሪያ ማቴሪያሎች
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ለክፍልዎ የተመደቡ የፒዲኤፍ መጻሕፍት፣ ማስታወሻዎች፣ የድምፅና የቪዲዮ ትምህርቶች
          </p>
        </div>
        <Badge variant="gold" size="sm">
          {resources.length} ማቴሪያሎች
        </Badge>
      </div>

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
        <Card variant="default" padding="lg" className="text-center text-slate-400 py-14 space-y-2">
          <BookOpen className="w-10 h-10 mx-auto opacity-40" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            ምንም የተመደቡ የመማሪያ ማቴሪያሎች አልተገኙም።
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((r) => {
            const gradesList = Array.isArray(r.targetGrades) && r.targetGrades.length > 0
              ? r.targetGrades
              : r.targetGrade
              ? [r.targetGrade]
              : [];
            return (
              <Card
                key={r._id}
                variant="default"
                padding="lg"
                className="hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <span className="text-2xl p-2.5 bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/50 rounded-xl shrink-0">
                    {TYPE_ICONS[r.resourceType] || '📄'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-slate-900 dark:text-white leading-snug">
                        {r.title}
                      </h3>
                      <Badge variant="neutral" size="xs">{r.resourceType || 'ፋይል'}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {r.audience === 'All' ? (
                        <Badge variant="info" size="xs">🌍 ለሁሉም ክፍሎች</Badge>
                      ) : r.audience === 'Grade' && gradesList.length > 0 ? (
                        gradesList.map((g) => (
                          <Badge key={g} variant="primary" size="xs">🏫 {formatGradeAmharic(g)}</Badge>
                        ))
                      ) : r.course?.name ? (
                        <Badge variant="gold" size="xs">📘 {r.course.name}</Badge>
                      ) : null}
                    </div>

                    {r.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                        {r.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3">
                    {r.fileUrl && (
                      <a
                        href={r.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> አውርድ / ክፈት
                      </a>
                    )}
                    {r.externalLink && (
                      <a
                        href={r.externalLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> ተመልከት
                      </a>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    📅 {formatEthiopianDate(r.uploadDate || r.createdAt)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentResources;
