# TEST_GRADING_FLOW.md - hands-on test of the result workflow (status: written, NOT yet run by you)

Use a test class and a test student only. Use two browser windows (or one normal + one private window) so you can be the principal and the teacher at the same time.

## A. One-time setup (principal / admin window)
1. Settings > Academic calendar: create a session (e.g. 2026/2027) and click **Make current** on First Term. Leave "Result entry" open.
2. Classes: add `TEST JSS1` (level: Junior Secondary). Subjects: add `Mathematics` (MTH).
3. Teachers & Staff: Add staff > Teacher. Copy the one-time password.
4. Class-Subject Assignments: choose `TEST JSS1`, add Mathematics, choose that teacher.
5. Students: Add student into `TEST JSS1` (add two, so you can see differences). Copy the passwords.
6. Parents: Add parent, link one of the test students. Copy the password.

## B. Teacher window (private window)
1. Sign in as the teacher, set the new password. Open **Grading**, pick TEST JSS1 - Mathematics, **Start result sheet**.
2. Type scores, tick "Absent" for one student, press **Save draft**. Reload the page: scores must still be there.
3. Leave one score empty for the other student, press **Submit**: it must refuse and highlight the empty cell.
4. Fill it in (try 25 in a box whose maximum is 20: it must refuse), then **Submit for review**. The sheet turns "Submitted" and becomes read-only. Test **Recall to edit**, then submit again.

## C. Principal window
1. **Result Review** > Submitted tab: the sheet is listed. **View** shows all scores, totals, grades and the history.
2. **Reject** with a reason (a short reason must be refused). Teacher window: the reason appears; fix a score and submit again; the list shows "resubmitted 1x".
3. **Approve**. Check: the student and parent still see NOTHING.
4. Publish results: choose TEST JSS1 > **Publish**. Now sign in as the student and as the parent: **Results** shows the subject, totals and grade. The other student's scores are never visible.
5. **Reopen** with a reason: student/parent lose sight of the results; the teacher can edit again. Approve + publish again.

## D. Things that must NOT work (report any that do)
- The teacher opening another teacher's class (not listed), or approving their own sheet.
- A parent seeing a child that is not linked, or any result before it is published.
- Saving a score above the maximum, or editing while "Submitted" / "Approved" / "Published".

Send me screenshots of anything unexpected, with the exact error text.
