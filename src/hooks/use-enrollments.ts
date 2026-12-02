import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'sonner';

export type EnrollmentRow = {
  id: string;
  student_id: string;
  student_full_name: string;
  student_admission_number: string | null;
  student_tier: string;
  class_subject_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  is_offering: boolean;
  created_at: string;
  updated_at: string;
};

export const useStudentEnrollments = (classId?: string) => {
  return useQuery({
    queryKey: ['student-enrollments', classId],
    queryFn: async () => {
      if (!classId) {
        return [];
      }

      const { data, error } = await supabase.rpc(
        'get_student_enrollments',
        { p_class_id: classId }
      );

      if (error) throw error;

      return (data || []) as EnrollmentRow[];
    },
    enabled: Boolean(classId),
  });
};

export const useUpsertEnrollment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      student_id: string;
      class_subject_id: string;
      is_offering: boolean;
    }) => {
      const { data, error } = await supabase.rpc(
        'upsert_student_enrollment',
        payload
      );

      if (error) throw error;

      if (data?.success !== true) {
        throw new Error(data?.error || 'Failed to update enrollment');
      }

      return data;
    },

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['student-enrollments'],
      });
      toast.success('Enrollment updated');
    },

    onError: (err: any) => {
      toast.error(err.message || 'Failed to update enrollment');
    },
  });
};

export const useBulkUpsertEnrollments = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Array<{
      student_id: string;
      class_subject_id: string;
      is_offering: boolean;
    }>) => {
      const { data, error } = await supabase.rpc(
        'bulk_upsert_enrollments',
        { p_enrollments: payload as any }
      );

      if (error) throw error;

      if (data?.success !== true) {
        throw new Error(data?.error || 'Failed to save enrollments');
      }

      return data;
    },

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['student-enrollments'],
      });
      toast.success('Enrollments saved successfully');
    },

    onError: (err: any) => {
      toast.error(err.message || 'Failed to save enrollments');
    },
  });
};
