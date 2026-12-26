'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/apiClient';

export const ATTENDANCE_REPORT_QUERY_KEY = ['attendance-report'];
export const ATTENDANCE_SESSIONS_QUERY_KEY = ['attendance-sessions'];

// Strip client-only filter keys (like `search`) so typing in the search bar never triggers a backend refetch
const stripClientOnlyFilters = (filters = {}) => {
  const { search: _ignoredSearch, ...serverFilters } = filters || {};
  return serverFilters;
};

export function useAttendanceReport(filters = {}, enabled = true) {
  const serverFilters = stripClientOnlyFilters(filters);

  return useQuery({
    queryKey: [...ATTENDANCE_REPORT_QUERY_KEY, serverFilters],
    queryFn: async () => {
      const params = new URLSearchParams();
      Object.entries(serverFilters).forEach(([key, val]) => {
        if (val && String(val).trim() !== '') {
          params.append(key, String(val).trim());
        }
      });

      const res = await apiFetch(`/api/admin/attendance/report?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'የመገኘት መረጃን ማምጣት አልተቻለም');
      }
      const data = await res.json().catch(() => []);
      return Array.isArray(data) ? data : data.attendances || data.records || data.attendance || data.data || [];
    },
    enabled,
  });
}

export function useAttendanceSessions(filters = {}, enabled = true) {
  const { startDate, endDate, grade } = filters || {};
  return useQuery({
    queryKey: [...ATTENDANCE_SESSIONS_QUERY_KEY, { startDate, endDate, grade }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (grade) params.append('grade', grade);
      params.append('limit', '100');

      const res = await apiFetch(`/api/education/attendance/sessions?${params.toString()}`);
      if (!res.ok) return [];
      const data = await res.json().catch(() => ({}));
      return Array.isArray(data) ? data : data.sessions || [];
    },
    enabled,
    staleTime: 30_000,
  });
}

export function useUpdateAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, note, excuseReason }) => {
      const res = await apiFetch(`/api/admin/attendance/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, note, excuseReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'የመገኘት መረጃን ማስተካከል አልተቻለም');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_REPORT_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_SESSIONS_QUERY_KEY });
    },
  });
}

export function useBulkUpdateAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recordIds, status, note, excuseReason }) => {
      const res = await apiFetch('/api/admin/attendance/bulk-status', {
        method: 'PATCH',
        body: JSON.stringify({ recordIds, status, note, excuseReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'የቡድን ማስተካከያ አልተሳካም');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_REPORT_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_SESSIONS_QUERY_KEY });
    },
  });
}

export function useDeleteAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await apiFetch(`/api/admin/attendance/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'የመገኘት መረጃን መሰረዝ አልተቻለም');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_REPORT_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ATTENDANCE_SESSIONS_QUERY_KEY });
    },
  });
}
