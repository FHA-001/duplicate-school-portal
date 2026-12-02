import { useState, useMemo } from 'react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { useClasses } from '@/hooks/use-academics';
import { useStudentEnrollments, useBulkUpsertEnrollments } from '@/hooks/use-enrollments';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save, RefreshCw, Check, X, Users, BookOpen } from 'lucide-react';
import { toast } from 'sonner';

export default function StudentEnrollments() {
  const { data: classesData = [], isLoading: loadingClasses } = useClasses();
  const classes = classesData as any[];

  // Filter to only Senior Secondary classes
  const sssClasses = classes.filter((c: any) => 
    c.tier && c.tier.toLowerCase().includes('senior')
  );

  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const { data: enrollmentsData = [], isLoading: loadingEnrollments } = useStudentEnrollments(selectedClassId || undefined);
  const enrollments = enrollmentsData as any[];

  const bulkSave = useBulkUpsertEnrollments();

  // Group enrollments by student and subject for matrix display
  const { students, subjects, enrollmentMatrix } = useMemo(() => {
    if (!enrollments.length) {
      return { students: [], subjects: [], enrollmentMatrix: new Map() };
    }

    const studentsMap = new Map<string, any>();
    const subjectsMap = new Map<string, any>();
    const matrix = new Map<string, boolean>(); // key: "studentId_subjectId", value: is_offering

    enrollments.forEach((e: any) => {
      // Collect unique students
      if (!studentsMap.has(e.student_id)) {
        studentsMap.set(e.student_id, {
          id: e.student_id,
          full_name: e.student_full_name,
          admission_number: e.student_admission_number,
          tier: e.student_tier,
        });
      }

      // Collect unique subjects
      if (!subjectsMap.has(e.subject_id)) {
        subjectsMap.set(e.subject_id, {
          id: e.subject_id,
          name: e.subject_name,
          code: e.subject_code,
        });
      }

      // Build matrix
      matrix.set(`${e.student_id}_${e.class_subject_id}`, e.is_offering);
    });

    return {
      students: Array.from(studentsMap.values()),
      subjects: Array.from(subjectsMap.values()),
      enrollmentMatrix: matrix,
    };
  }, [enrollments]);

  // Local state for toggles (unsaved changes)
  const [localToggles, setLocalToggles] = useState<Map<string, boolean>>(new Map());

  const hasUnsavedChanges = localToggles.size > 0;

  const handleToggle = (studentId: string, classSubjectId: string, currentOffering: boolean) => {
    const key = `${studentId}_${classSubjectId}`;
    setLocalToggles(prev => {
      const next = new Map(prev);
      next.set(key, !currentOffering);
      return next;
    });
  };

  const handleSave = async () => {
    if (!hasUnsavedChanges) return;

    const payload = Array.from(localToggles.entries()).map(([key, isOffering]) => {
      const [studentId, classSubjectId] = key.split('_');
      return {
        student_id: studentId,
        class_subject_id: classSubjectId,
        is_offering: isOffering,
      };
    });

    await bulkSave.mutateAsync(payload);
    setLocalToggles(new Map());
  };

  const handleReset = () => {
    setLocalToggles(new Map());
  };

  // Bulk actions
  const handleOfferAllForSubject = (classSubjectId: string) => {
    students.forEach((student: any) => {
      const key = `${student.id}_${classSubjectId}`;
      setLocalToggles(prev => {
        const next = new Map(prev);
        next.set(key, true);
        return next;
      });
    });
    toast.success(`All students enrolled in subject`);
  };

  const handleExcludeAllForSubject = (classSubjectId: string) => {
    students.forEach((student: any) => {
      const key = `${student.id}_${classSubjectId}`;
      setLocalToggles(prev => {
        const next = new Map(prev);
        next.set(key, false);
        return next;
      });
    });
    toast.success(`All students excluded from subject`);
  };

  const getOfferingStatus = (studentId: string, classSubjectId: string) => {
    const key = `${studentId}_${classSubjectId}`;
    if (localToggles.has(key)) {
      return localToggles.get(key);
    }
    return enrollmentMatrix.get(key) ?? true; // Default to true if no enrollment row (legacy)
  };

  if (loadingClasses) {
    return (
      <DashboardLayout role="admin">
        <div className="flex items-center justify-center p-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="admin">
      <ProtectedRoute requiredRole="admin">
        <div className="space-y-6">
          <PageHeader title="Student Subject Enrollments" />

          {/* Class Selector */}
          <div className="flex items-center gap-4">
            <div className="flex-1 max-w-md">
              <label className="text-sm font-medium mb-2 block">Select SSS Class</label>
              <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a Senior Secondary class" />
                </SelectTrigger>
                <SelectContent>
                  {sssClasses.length === 0 ? (
                    <div className="p-2 text-sm text-muted-foreground">
                      No Senior Secondary classes found
                    </div>
                  ) : (
                    sssClasses.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {selectedClassId && (
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  setSelectedClassId('');
                  setLocalToggles(new Map());
                }}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Enrollment Matrix */}
          {selectedClassId && (
            <>
              {loadingEnrollments ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : students.length === 0 ? (
                <div className="text-center p-8 border rounded-lg bg-muted/50">
                  <Users className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                  <p className="text-muted-foreground">No active students found in this class</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Action Bar */}
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                      {students.length} students × {subjects.length} subjects
                    </p>
                    <div className="flex gap-2">
                      {hasUnsavedChanges && (
                        <>
                          <Button variant="outline" onClick={handleReset}>
                            Reset
                          </Button>
                          <Button onClick={handleSave} disabled={bulkSave.isPending}>
                            {bulkSave.isPending ? (
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                              <Save className="h-4 w-4 mr-2" />
                            )}
                            Save Changes ({localToggles.size})
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Matrix Table */}
                  <div className="border rounded-lg overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="sticky left-0 bg-background z-10 min-w-[200px]">
                            Student
                          </TableHead>
                          {subjects.map((subject: any) => (
                            <TableHead key={subject.id} className="min-w-[120px]">
                              <div className="space-y-1">
                                <div className="font-medium">{subject.name}</div>
                                <div className="text-xs text-muted-foreground">
                                  {subject.code}
                                </div>
                                <div className="flex gap-1 pt-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-1 text-xs"
                                    onClick={() => {
                                      const classSubjectId = enrollments.find(
                                        (e: any) => e.subject_id === subject.id
                                      )?.class_subject_id;
                                      if (classSubjectId) {
                                        handleOfferAllForSubject(classSubjectId);
                                      }
                                    }}
                                  >
                                    All
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-1 text-xs text-destructive"
                                    onClick={() => {
                                      const classSubjectId = enrollments.find(
                                        (e: any) => e.subject_id === subject.id
                                      )?.class_subject_id;
                                      if (classSubjectId) {
                                        handleExcludeAllForSubject(classSubjectId);
                                      }
                                    }}
                                  >
                                    None
                                  </Button>
                                </div>
                              </div>
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {students.map((student: any) => (
                          <TableRow key={student.id}>
                            <TableCell className="sticky left-0 bg-background z-10 font-medium">
                              <div>
                                <div>{student.full_name}</div>
                                <div className="text-xs text-muted-foreground">
                                  {student.admission_number}
                                </div>
                              </div>
                            </TableCell>
                            {subjects.map((subject: any) => {
                              const enrollment = enrollments.find(
                                (e: any) => e.student_id === student.id && e.subject_id === subject.id
                              );
                              const classSubjectId = enrollment?.class_subject_id;
                              const isOffering = getOfferingStatus(student.id, classSubjectId);
                              const hasChange = localToggles.has(`${student.id}_${classSubjectId}`);

                              return (
                                <TableCell key={subject.id}>
                                  {classSubjectId ? (
                                    <Button
                                      variant={isOffering ? 'default' : 'outline'}
                                      size="sm"
                                      className={`w-16 ${hasChange ? 'ring-2 ring-primary' : ''}`}
                                      onClick={() => handleToggle(student.id, classSubjectId, isOffering)}
                                    >
                                      {isOffering ? (
                                        <Check className="h-4 w-4" />
                                      ) : (
                                        <X className="h-4 w-4 text-destructive" />
                                      )}
                                    </Button>
                                  ) : (
                                    <span className="text-muted-foreground text-sm">—</span>
                                  )}
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Legend */}
                  <div className="flex items-center gap-6 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-green-600" />
                      <span>Student offers subject</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <X className="h-4 w-4 text-destructive" />
                      <span>Student excluded from subject</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-primary rounded" />
                      <span>Unsaved change</span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Info Box */}
          {selectedClassId && !loadingEnrollments && students.length > 0 && (
            <div className="bg-muted/50 border rounded-lg p-4">
              <h4 className="font-medium mb-2 flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Enrollment Rules
              </h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li>Enrollment only applies to Senior Secondary (SSS 1-3) classes</li>
                <li>No enrollment row = legacy behavior (student can take subject)</li>
                <li>Explicit exclusion (X) prevents grade entry for that subject</li>
                <li>Teachers and admins cannot save grades for excluded subjects</li>
              </ul>
            </div>
          )}
        </div>
      </ProtectedRoute>
    </DashboardLayout>
  );
}
