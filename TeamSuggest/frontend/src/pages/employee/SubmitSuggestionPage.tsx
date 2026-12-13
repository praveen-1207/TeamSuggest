import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { TextAreaField, SelectField, TextField } from '../../components/forms/Field';
import { TopBar } from '../../components/layout/TopBar';
import { useCreateSuggestion, useEmployeeProjects, useMeta } from '../../hooks/queries';
import { errorMessage, fieldErrors } from '../../services/api';

const LIMITS = { title: [5, 120], description: [15, 500], expected_improvement: [10, 250], reason: [10, 250] } as const;
type FieldName = 'project_id' | 'category' | keyof typeof LIMITS;
const EMPTY = { project_id: '', category: '', title: '', description: '', expected_improvement: '', reason: '' };

function validate(v: typeof EMPTY): Partial<Record<FieldName, string>> {
  const e: Partial<Record<FieldName, string>> = {};
  if (!v.project_id) e.project_id = 'Select one of your assigned projects.';
  if (!v.category) e.category = 'Select a category.';
  (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).forEach((k) => {
    const [min] = LIMITS[k];
    if (v[k].trim().length < min) e[k] = `Enter at least ${min} characters.`;
  });
  return e;
}

export default function SubmitSuggestionPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projects = useEmployeeProjects();
  const meta = useMeta();
  const create = useCreateSuggestion();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState(false);

  // Preselect from ?project=PRJ-01 once the assigned list is known (only assigned projects can match).
  const preset = params.get('project');
  useEffect(() => {
    if (!preset || !projects.data) return;
    const match = projects.data.find((p) => p.code === preset);
    if (match) setValues((v) => (v.project_id ? v : { ...v, project_id: match.id }));
  }, [preset, projects.data]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => navigate('/employee/suggestions'), 900);
    return () => clearTimeout(t);
  }, [done, navigate]);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };
  const counter = (k: keyof typeof LIMITS) => `${values[k].length} / ${LIMITS[k][1]}`;
  const ready = useMemo(() => !!projects.data && !!meta.data, [projects.data, meta.data]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setServerError('');
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      await create.mutateAsync({
        project_id: values.project_id, category: values.category, title: values.title.trim(),
        description: values.description.trim(), expected_improvement: values.expected_improvement.trim(), reason: values.reason.trim(),
      });
      setDone(true);
    } catch (err) {
      setErrors((x) => ({ ...x, ...fieldErrors(err) }));
      setServerError(errorMessage(err));
    }
  }

  return (
    <>
      <TopBar index={<Link to="/employee" className="hover:text-ink">← BACK TO HOME</Link>} title="NEW SUGGESTION CUE" />
      <main className="flex-1 p-6 md:p-8 max-w-3xl w-full">
        <div className="mb-6">
          <h1 className="font-headline text-headline-lg text-ink">Submit Suggestion</h1>
          <p className="font-body text-body-md text-on-surface-variant">Only projects assigned to you are available. Submitted suggestions enter the Team Lead queue as Pending.</p>
        </div>
        {done && <div className="mb-6"><Alert tone="success"><span className="font-bold">Suggestion logged with Pending status. Redirecting to My Suggestions...</span></Alert></div>}
        {serverError && <div className="mb-6"><Alert tone="error">{serverError}</Alert></div>}
        {(projects.isLoading || meta.isLoading) && <LoadingBlock />}
        {(projects.isError || meta.isError) && <ErrorState message={errorMessage(projects.error ?? meta.error)} onRetry={() => { projects.refetch(); meta.refetch(); }} />}
        {ready && projects.data!.length === 0 && <Alert tone="info">You have no assigned projects, so there is nothing to submit a suggestion for yet.</Alert>}
        {ready && projects.data!.length > 0 && (
          <form onSubmit={onSubmit} noValidate className="border border-ink bg-surface-container-lowest rounded-lg p-6 md:p-8 flex flex-col gap-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <SelectField label="Assigned Project *" value={values.project_id} onChange={set('project_id')} error={errors.project_id}>
                <option value="">Select assigned project</option>
                {projects.data!.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </SelectField>
              <SelectField label="Category *" value={values.category} onChange={set('category')} error={errors.category}>
                <option value="">Select category</option>
                {meta.data!.categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </SelectField>
            </div>
            <TextField label="Suggestion Title *" counter={counter('title')} maxLength={LIMITS.title[1]} value={values.title} onChange={set('title')}
              placeholder="Concise summary of the proposed improvement" error={errors.title} />
            <TextAreaField label="Detailed Description *" counter={counter('description')} rows={4} maxLength={LIMITS.description[1]} value={values.description}
              onChange={set('description')} placeholder="Describe the technical or interface change in detail..." error={errors.description} />
            <TextAreaField label="Expected Improvement *" counter={counter('expected_improvement')} rows={2} maxLength={LIMITS.expected_improvement[1]}
              value={values.expected_improvement} onChange={set('expected_improvement')} placeholder="What measurable or experiential improvement will this deliver?" error={errors.expected_improvement} />
            <TextAreaField label="Reason for Suggestion *" counter={counter('reason')} rows={2} maxLength={LIMITS.reason[1]} value={values.reason}
              onChange={set('reason')} placeholder="Why is this needed now?" error={errors.reason} />
            <div className="border-t border-rule-gray pt-5 flex flex-wrap items-center justify-end gap-3">
              <Link to="/employee" className="px-5 py-2.5 bg-surface-container-lowest text-ink border border-ink rounded-md font-label text-label-lg uppercase hover:bg-surface-container transition-colors duration-state-change">Cancel</Link>
              <button type="submit" disabled={create.isPending || done}
                className="px-5 py-2.5 bg-mineral-blue text-on-mineral-blue border border-mineral-blue rounded-md font-label text-label-lg uppercase hover:bg-ink hover:border-ink transition-colors duration-state-change disabled:opacity-60">
                {create.isPending ? 'Submitting…' : 'Submit Suggestion'}
              </button>
            </div>
          </form>
        )}
      </main>
    </>
  );
}
