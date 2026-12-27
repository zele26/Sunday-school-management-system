'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  UploadCloud,
  Download,
  ExternalLink,
  Trash2,
  Edit2,
  Send,
  Search,
  X,
  CheckCircle2,
  RefreshCw,
  BookOpen,
  Link2,
  Paperclip,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';

const ALL_GRADES = Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`);

const RESOURCE_TYPES = [
  { value: 'PDF', label: '📄 ፒዲኤፍ (PDF)', icon: '📄' },
  { value: 'Book', label: '📚 መጽሐፍ (Book)', icon: '📚' },
  { value: 'Document', label: '📝 ማስታወሻ (Document)', icon: '📝' },
  { value: 'Audio', label: '🎵 ድምፅ / መዝሙር (Audio)', icon: '🎵' },
  { value: 'Video', label: '🎬 ቪዲዮ (Video)', icon: '🎬' },
  { value: 'YouTube', label: '▶️ ዩቲዩብ (YouTube)', icon: '▶️' },
  { value: 'Link', label: '🔗 ሊንክ (Link)', icon: '🔗' },
  { value: 'Image', label: '🖼️ ምስል (Image)', icon: '🖼️' },
  { value: 'Other', label: '📦 ሌላ (Other)', icon: '📦' },
];

const TYPE_ICON = Object.fromEntries(RESOURCE_TYPES.map((t) => [t.value, t.icon]));

const extractGradeNum = (g) => {
  const m = String(g || '').match(/\d+/);
  return m ? m[0] : '';
};

const getResourceGradesList = (r) => {
  if (Array.isArray(r.targetGrades) && r.targetGrades.length > 0) return r.targetGrades;
  if (r.targetGrade) return [r.targetGrade];
  if (r.grade) return [r.grade];
  return [];
};

const SHIFT_LABEL = {
  all: 'ሁሉም ፈረቃ',
  weekend: '☀️ ቀን',
  night: '🌙 ማታ',
  distance: '🌐 የርቀት',
};

const EMPTY_FORM = {
  title: '',
  description: '',
  audience: 'Grade', // 'Grade' | 'All' | 'Course'
  targetGrades: ['Grade 1'],
  targetShift: 'all',
  course: '',
  resourceType: 'PDF',
  fileUrl: '',
  fileName: '',
  externalLink: '',
  notifyTelegram: true,
};

const ResourcesManagement = () => {
  const [resources, setResources] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gradeFilter, setGradeFilter] = useState('all'); // 'all' | 'All' | 'Grade 1'..'Grade 12'
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notifyingId, setNotifyingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [resList, coursesRes] = await Promise.allSettled([
        apiFetch('/api/resources/admin/all'),
        apiFetch('/api/admin/courses'),
      ]);

      if (resList.status === 'fulfilled' && resList.value.ok) {
        const data = await resList.value.json();
        setResources(Array.isArray(data) ? data : []);
      }
      if (coursesRes.status === 'fulfilled' && coursesRes.value.ok) {
        const cData = await coursesRes.value.json();
        const arr = Array.isArray(cData) ? cData : cData?.courses || [];
        setCourses(arr);
      }
    } catch (err) {
      toast.error('ግብአቶችን ማምጣት አልተቻለም');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const stats = useMemo(() => {
    const byGrade = resources.filter((r) => r.audience === 'Grade').length;
    const forAll = resources.filter((r) => r.audience === 'All').length;
    const pending = resources.filter((r) => r.status === 'Pending').length;
    return { total: resources.length, byGrade, forAll, pending };
  }, [resources]);

  const gradeCounts = useMemo(() => {
    const counts = { all: resources.length, All: 0 };
    ALL_GRADES.forEach((g) => {
      counts[g] = 0;
    });
    for (const r of resources) {
      if (r.audience === 'All') {
        counts.All++;
      } else if (r.audience === 'Grade') {
        const nums = new Set(getResourceGradesList(r).map(extractGradeNum).filter(Boolean));
        nums.forEach((n) => {
          const key = `Grade ${n}`;
          if (counts[key] !== undefined) counts[key]++;
        });
      }
    }
    return counts;
  }, [resources]);

  const filteredResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resources.filter((r) => {
      if (typeFilter !== 'all' && r.resourceType !== typeFilter) return false;
      if (gradeFilter === 'All') {
        if (r.audience !== 'All') return false;
      } else if (gradeFilter !== 'all') {
        const targetNum = extractGradeNum(gradeFilter);
        const list = getResourceGradesList(r);
        const matchesGrade = r.audience === 'Grade' && list.some((g) => extractGradeNum(g) === targetNum);
        if (!matchesGrade) return false;
      }
      if (q) {
        const hay = `${r.title || ''} ${r.description || ''} ${r.resourceType || ''} ${r.targetGrade || ''} ${(r.targetGrades || []).join(' ')} ${r.course?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, gradeFilter, typeFilter, searchQuery]);

  const openCreateModal = (preselectedGrade = null) => {
    const initialGrades =
      preselectedGrade && preselectedGrade !== 'all' && preselectedGrade !== 'All'
        ? [preselectedGrade]
        : gradeFilter !== 'all' && gradeFilter !== 'All'
        ? [gradeFilter]
        : ['Grade 1'];
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      audience: preselectedGrade === 'All' || gradeFilter === 'All' ? 'All' : 'Grade',
      targetGrades: initialGrades,
    });
    setShowModal(true);
  };

  const openEditModal = (r) => {
    setEditingId(r._id);
    setForm({
      title: r.title || '',
      description: r.description || '',
      audience: r.audience || 'Grade',
      targetGrades: getResourceGradesList(r).length > 0 ? getResourceGradesList(r) : ['Grade 1'],
      targetShift: r.targetShift || 'all',
      course: r.course?._id || r.course || '',
      resourceType: r.resourceType || 'PDF',
      fileUrl: r.fileUrl || '',
      fileName: r.fileName || '',
      externalLink: r.externalLink || '',
      notifyTelegram: false,
    });
    setShowModal(true);
  };

  const toggleGradeSelection = (gradeVal) => {
    setForm((prev) => {
      const exists = prev.targetGrades.includes(gradeVal);
      const next = exists
        ? prev.targetGrades.filter((g) => g !== gradeVal)
        : [...prev.targetGrades, gradeVal];
      return { ...prev, targetGrades: next };
    });
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error('ፋይሉ ከ25MB በታች መሆን አለበት');
      return;
    }
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch('/api/upload/resource', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (res.ok && json.url) {
        // Auto-detect sensible type from extension if still default
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        let guessedType = form.resourceType;
        if (ext === 'pdf') guessedType = 'PDF';
        else if (['mp3', 'm4a', 'wav', 'ogg'].includes(ext)) guessedType = 'Audio';
        else if (['mp4', 'webm', 'mov'].includes(ext)) guessedType = 'Video';
        else if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) guessedType = 'Image';
        else if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) guessedType = 'Document';

        setForm((prev) => ({
          ...prev,
          fileUrl: json.url,
          fileName: json.fileName || file.name,
          resourceType: guessedType,
          title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        }));
        toast.success('ፋይሉ በተሳካ ሁኔታ ተጭኗል!');
      } else {
        toast.error(json.message || 'ፋይሉን መጫን አልተቻለም');
      }
    } catch (err) {
      toast.error(err.message || 'ፋይሉን መጫን አልተቻለም');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('እባክዎ የግብአቱን ርዕስ ያስገቡ');
      return;
    }
    if (form.audience === 'Grade' && form.targetGrades.length === 0) {
      toast.error('እባክዎ ቢያንስ አንድ ክፍል ይምረጡ');
      return;
    }
    if (form.audience === 'Course' && !form.course) {
      toast.error('እባክዎ ኮርስ ይምረጡ');
      return;
    }
    if (!form.fileUrl.trim() && !form.externalLink.trim()) {
      toast.error('እባክዎ ፋይል ይጫኑ ወይም ሊንክ ያስገቡ');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        audience: form.audience,
        targetGrades: form.audience === 'Grade' ? form.targetGrades : [],
        targetGrade: form.audience === 'Grade' ? form.targetGrades[0] || '' : '',
        targetShift: form.targetShift,
        course: form.audience === 'Course' ? form.course : null,
        resourceType: form.resourceType,
        fileUrl: form.fileUrl.trim(),
        fileName: form.fileName.trim(),
        externalLink: form.externalLink.trim(),
        notifyTelegram: !editingId && form.notifyTelegram,
      };

      const url = editingId ? `/api/resources/${editingId}` : '/api/resources';
      const method = editingId ? 'PUT' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.message || (editingId ? 'ግብአቱ ተስተካክሏል!' : 'ግብአቱ በተሳካ ሁኔታ ተለቋል!'));
        setShowModal(false);
        fetchAll();
      } else {
        toast.error(json.message || 'ግብአቱን ማስቀመጥ አልተቻለም');
      }
    } catch (err) {
      toast.error(err.message || 'ስህተት ተፈጥሯል');
    } finally {
      setSaving(false);
    }
  };

  const handleNotifyTelegram = async (id) => {
    setNotifyingId(id);
    try {
      const res = await apiFetch(`/api/resources/${id}/notify-telegram`, { method: 'POST' });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'ወደ ቴሌግራም ግሩፕ ተልኳል!');
        fetchAll();
      } else {
        toast.error(json.message || 'ወደ ቴሌግራም ግሩፕ መላክ አልተቻለም');
      }
    } catch (err) {
      toast.error(err.message || 'ስህተት ተፈጥሯል');
    } finally {
      setNotifyingId(null);
    }
  };

  const handleApprove = async (id) => {
    try {
      const res = await apiFetch(`/api/resources/admin/approve/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Approved' }),
      });
      if (res.ok) {
        toast.success('ግብአቱ ጸድቋል!');
        fetchAll();
      }
    } catch {
      toast.error('ማጽደቅ አልተቻለም');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('ይህንን ግብአት መሰረዝ እርግጠኛ ነዎት?')) return;
    setDeletingId(id);
    try {
      const res = await apiFetch(`/api/resources/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('ግብአቱ ተሰርዟል');
        setResources((prev) => prev.filter((r) => r._id !== id));
      } else {
        const json = await res.json().catch(() => ({}));
        toast.error(json.message || 'መሰረዝ አልተቻለም');
      }
    } catch {
      toast.error('መሰረዝ አልተቻለም');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="የመጽሐፍትና ዲጂታል ግብአቶች (Resources by Grade)"
        subtitle="ለእያንዳንዱ ክፍል (1ኛ–12ኛ) የፒዲኤፍ መጻሕፍትን፣ ማስታወሻዎችን፣ የድምፅና የቪዲዮ ትምህርቶችን ይጫኑ እና ለተማሪዎች ያጋሩ።"
        icon={FileText}
        badge={<Badge variant="neutral" size="sm">{resources.length} ግብአቶች</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={fetchAll} disabled={loading} className="gap-1.5">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>አድስ</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => openCreateModal()} className="gap-1.5 font-semibold">
              <UploadCloud className="w-4 h-4" />
              <span>+ ግብአት ጫን</span>
            </Button>
          </div>
        }
      />

      {/* Quick Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <span className="text-xs text-slate-500 font-medium">ጠቅላላ ግብአቶች</span>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">በክፍል የተመደቡ (By Grade)</span>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">{stats.byGrade}</div>
        </Card>
        <Card className="p-4">
          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">ለሁሉም ክፍሎች (All)</span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{stats.forAll}</div>
        </Card>
        <Card className="p-4">
          <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">በመጠባበቅ ላይ (Pending)</span>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.pending}</div>
        </Card>
      </div>

      {/* Grade Filter Pills + Search */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `ሁሉም (${gradeCounts.all})` },
            { id: 'All', label: `🌍 ለሁሉም (${gradeCounts.All})` },
            ...ALL_GRADES.map((g) => ({
              id: g,
              label: `${formatGradeAmharic(g)} (${gradeCounts[g] || 0})`,
            })),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGradeFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                gradeFilter === tab.id
                  ? 'bg-[#1657b8] text-white border-[#1657b8] shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="በርዕስ፣ በክፍል ወይም በመግለጫ ፈልግ..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="all">ሁሉም ዓይነቶች</option>
            {RESOURCE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
      </Card>

      {/* Resources Grid */}
      {loading ? (
        <Card className="py-16 text-center text-slate-500">
          <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold">ግብአቶች በመጫን ላይ ናቸው...</p>
        </Card>
      ) : filteredResources.length === 0 ? (
        <Card variant="subtle" padding="lg" className="text-center py-14 space-y-3">
          <BookOpen className="w-12 h-12 mx-auto text-slate-400 opacity-50" />
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              {gradeFilter !== 'all' && gradeFilter !== 'All'
                ? `ለ${formatGradeAmharic(gradeFilter)} እስካሁን የተጫነ ግብአት የለም`
                : 'ምንም የተጫኑ ግብአቶች አልተገኙም'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ፒዲኤፍ መጻሕፍትን፣ ማስታወሻዎችን፣ የድምፅ መዝሙራትን ወይም ሊንኮችን በቀላሉ ይጫኑ።
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => openCreateModal()} className="gap-1.5">
            <UploadCloud className="w-4 h-4" />
            <span>
              {gradeFilter !== 'all' && gradeFilter !== 'All'
                ? `ለ${formatGradeAmharic(gradeFilter)} ግብአት ጫን`
                : '+ አዲስ ግብአት ጫን'}
            </span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredResources.map((r) => {
            const gList = getResourceGradesList(r);
            return (
              <Card key={r._id} className="p-4 sm:p-5 flex flex-col justify-between gap-3 hover:shadow-md transition-shadow">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-2xl shrink-0">
                    {TYPE_ICON[r.resourceType] || '📄'}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                        {r.title}
                      </h4>
                      <Badge
                        variant={r.status === 'Approved' ? 'success' : r.status === 'Rejected' ? 'danger' : 'warning'}
                        size="xs"
                      >
                        {r.status === 'Approved' ? 'የጸደቀ' : r.status === 'Rejected' ? 'ውድቅ' : 'በመጠባበቅ'}
                      </Badge>
                    </div>

                    {/* Audience & Grade Badges */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral" size="xs">{r.resourceType}</Badge>
                      {r.audience === 'All' ? (
                        <Badge variant="info" size="xs">🌍 ሁሉም ክፍሎች</Badge>
                      ) : r.audience === 'Grade' ? (
                        gList.map((g) => (
                          <Badge key={g} variant="primary" size="xs">🏫 {formatGradeAmharic(g)}</Badge>
                        ))
                      ) : r.course?.name ? (
                        <Badge variant="gold" size="xs">📘 {r.course.name}</Badge>
                      ) : null}
                      {r.targetShift && r.targetShift !== 'all' && (
                        <Badge variant="warning" size="xs">{SHIFT_LABEL[r.targetShift] || r.targetShift}</Badge>
                      )}
                      {r.notifiedTelegram && (
                        <Badge variant="success" size="xs">✈️ ቴሌግራም ተልኳል</Badge>
                      )}
                    </div>

                    {r.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                        {r.description}
                      </p>
                    )}

                    <p className="text-[11px] text-slate-400">
                      📅 {formatEthiopianDate(r.uploadDate || r.createdAt)}
                      {r.uploadedBy?.fullName ? ` • 👤 ${r.uploadedBy.fullName}` : ''}
                    </p>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {r.fileUrl && (
                      <a
                        href={r.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[#1657b8] dark:text-blue-400 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" /> ፋይል ክፈት
                      </a>
                    )}
                    {r.externalLink && (
                      <a
                        href={r.externalLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> ሊንክ ክፈት
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {r.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleApprove(r._id)}
                        title="አጽድቅ"
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    )}
                    {(r.audience === 'Grade' || r.audience === 'All') && r.status === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => handleNotifyTelegram(r._id)}
                        disabled={notifyingId === r._id}
                        title="ወደ የክፍሉ ቴሌግራም ግሩፕ ላክ"
                        className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(r)}
                      title="አስተካክል"
                      className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r._id)}
                      disabled={deletingId === r._id}
                      title="ሰርዝ"
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Post / Edit Resource Modal (solid background) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <UploadCloud className="w-5 h-5 text-[#1657b8]" />
                  {editingId ? 'ግብአቱን አስተካክል (Edit Resource)' : 'አዲስ የመማሪያ ግብአት ጫን (Post Resource)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ግብአቱ ወዲያውኑ በተመረጡት ክፍሎች የተማሪዎች ዳሽቦርድ «ማቴሪያሎች» ውስጥ ይታያል።
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Target Audience Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  የሚደርሰው ለማን? (Target Audience)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'Grade', label: '🏫 ለክፍል ደረጃ' },
                    { id: 'All', label: '🌍 ለሁሉም ክፍሎች' },
                    { id: 'Course', label: '📘 ለኮርስ' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, audience: opt.id }))}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        form.audience === opt.id
                          ? 'border-[#1657b8] bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-300 ring-2 ring-[#1657b8]/20'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Multi-Select Grade Chips */}
              {form.audience === 'Grade' && (
                <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      ክፍል ይምረጡ (1 ወይም ከዚያ በላይ መምረጥ ይችላሉ)
                    </label>
                    <span className="text-[11px] font-bold text-[#1657b8] dark:text-blue-400">
                      {form.targetGrades.length} ተመርጧል
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    {ALL_GRADES.map((g) => {
                      const active = form.targetGrades.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleGradeSelection(g)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1657b8] text-white border-[#1657b8]'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                          }`}
                        >
                          {formatGradeAmharic(g)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Course Picker */}
              {form.audience === 'Course' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ኮርስ ይምረጡ (Course)
                  </label>
                  <select
                    value={form.course}
                    onChange={(e) => setForm((prev) => ({ ...prev, course: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">-- ኮርስ ይምረጡ --</option>
                    {courses.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} {c.grade ? `(${formatGradeAmharic(c.grade)})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Title + Type + Shift */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    የግብአቱ ርዕስ (Title) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="ምሳሌ፦ የ10ኛ ክፍል የትምህርተ ሃይማኖት መጽሐፍ (ምዕራፍ 1)"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    የፋይል ዓይነት (Type)
                  </label>
                  <select
                    value={form.resourceType}
                    onChange={(e) => setForm((prev) => ({ ...prev, resourceType: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {RESOURCE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ፈረቃ (Shift)
                  </label>
                  <select
                    value={form.targetShift}
                    onChange={(e) => setForm((prev) => ({ ...prev, targetShift: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="all">ሁሉም ፈረቃ (All Shifts)</option>
                    <option value="weekend">☀️ ቀን / ቅዳሜና እሁድ</option>
                    <option value="night">🌙 የማታ ፈረቃ</option>
                    <option value="distance">🌐 የርቀት ትምህርት</option>
                  </select>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  አጭር መግለጫ (Description)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="ተማሪዎች ይህንን ግብአት እንዴት እንዲጠቀሙበት አጭር ማብራሪያ..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                />
              </div>

              {/* File Upload & External Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-[#1657b8]" /> ፋይል ጫን (PDF / Book / Audio — እስከ 25MB)
                  </label>
                  <input
                    type="file"
                    onChange={handleFileUpload}
                    disabled={uploadingFile}
                    className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#1657b8] file:text-white hover:file:bg-[#124796] cursor-pointer"
                  />
                  {uploadingFile && (
                    <p className="text-[11px] font-bold text-[#1657b8]">⏳ ፋይሉ በመጫን ላይ ነው...</p>
                  )}
                  {form.fileUrl && !uploadingFile && (
                    <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 truncate">
                      ✅ {form.fileName || 'ፋይል ተያይዟል'}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-emerald-600" /> ወይም የውጭ ሊንክ (YouTube / Google Drive / URL)
                  </label>
                  <input
                    type="url"
                    value={form.externalLink}
                    onChange={(e) => setForm((prev) => ({ ...prev, externalLink: e.target.value }))}
                    placeholder="https://drive.google.com/... ወይም https://youtu.be/..."
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Telegram Group Notify Option (on new post) */}
              {!editingId && (form.audience === 'Grade' || form.audience === 'All') && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notifyTelegram}
                    onChange={(e) => setForm((prev) => ({ ...prev, notifyTelegram: e.target.checked }))}
                    className="w-4 h-4 rounded accent-[#1657b8]"
                  />
                  <span>✈️ ወደ ተመረጡት ክፍሎች የቴሌግራም ግሩፕ ወዲያውኑ አሳውቅ (Notify Grade Telegram Group)</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  ሰርዝ
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving || uploadingFile}
                  className="font-bold gap-1.5"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{saving ? 'በማስቀመጥ ላይ...' : editingId ? 'ለውጡን አስቀምጥ' : 'ግብአቱን ልቀቅ (Publish)'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResourcesManagement;
