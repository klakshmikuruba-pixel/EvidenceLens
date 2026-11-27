import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  type ExperienceLevel,
  type JobTypeOption,
  type RemotePreference,
} from '../../lib/authPolicy';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';

const JOB_TYPE_OPTIONS: { value: JobTypeOption; label: string }[] = [
  { value: 'internship', label: 'Internship' },
  { value: 'fresher', label: 'Fresher job' },
  { value: 'entry_level', label: 'Entry-level job' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { profile, profileLoading, profileError, updateProfileData } = useAuth();

  const [targetRole, setTargetRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('');
  const [preferredJobTypes, setPreferredJobTypes] = useState<JobTypeOption[]>([]);
  const [locationsText, setLocationsText] = useState('');
  const [remotePreference, setRemotePreference] = useState<RemotePreference>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setTargetRole(profile.targetRole || '');
    setExperienceLevel(profile.experienceLevel || '');
    setPreferredJobTypes(profile.preferredJobTypes || []);
    setLocationsText((profile.preferredLocations || []).join(', '));
    setRemotePreference(profile.remotePreference || '');
  }, [profile]);

  function toggleJobType(value: JobTypeOption) {
    setPreferredJobTypes((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  }

  async function saveSetup(skipOptional: boolean) {
    setError(null);
    setSaving(true);
    try {
      const parsedLocations = skipOptional
        ? profile?.preferredLocations || []
        : locationsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

      await updateProfileData({
        targetRole: skipOptional ? profile?.targetRole || '' : targetRole,
        experienceLevel: skipOptional ? profile?.experienceLevel || '' : experienceLevel,
        preferredJobTypes: skipOptional ? profile?.preferredJobTypes || [] : preferredJobTypes,
        preferredLocations: parsedLocations,
        remotePreference: skipOptional ? profile?.remotePreference || '' : remotePreference,
        onboardingCompleted: true,
      });

      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your career setup.');
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveSetup(false);
  }

  if (profileLoading) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading your profile from Firestore...</span>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-medium text-blue-700">Career Setup</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Tell EvidenceLens what you are aiming for
        </h1>
        <p className="text-sm leading-relaxed text-slate-600">
          These preferences are saved to your private Firestore profile and used to tailor job
          discovery and gap analysis. Every question below is optional—you can skip or update them
          anytime.
        </p>
      </header>

      {profileError && (
        <NoticeBanner variant="error" title="Profile connection issue">
          {profileError}
        </NoticeBanner>
      )}

      {error && (
        <NoticeBanner variant="error" title="Could not save career setup">
          {error}
        </NoticeBanner>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-6"
      >
        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-slate-800">
            What kind of opportunities are you looking for?
          </legend>
          <div className="flex flex-wrap gap-2">
            {JOB_TYPE_OPTIONS.map((option) => {
              const selected = preferredJobTypes.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => toggleJobType(option.value)}
                  aria-pressed={selected}
                  className={`min-h-10 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-700 bg-blue-50 text-blue-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <FormField
          id="onboarding-target-role"
          label="Target role"
          placeholder="e.g., Backend Developer Intern, Java Developer, Full-Stack Fresher"
          hint="Optional. Maximum 100 characters."
          maxLength={100}
          value={targetRole}
          onChange={(e) => setTargetRole(e.target.value)}
          disabled={saving}
        />

        <FormField
          id="onboarding-locations"
          label="Preferred locations"
          placeholder="e.g., Bengaluru, Hyderabad, Pune, Remote"
          hint="Optional. Separate multiple cities with commas (up to 10)."
          value={locationsText}
          onChange={(e) => setLocationsText(e.target.value)}
          disabled={saving}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="onboarding-remote" className="block text-sm font-medium text-slate-800">
              Remote preference
            </label>
            <select
              id="onboarding-remote"
              value={remotePreference}
              onChange={(e) => setRemotePreference(e.target.value as RemotePreference)}
              disabled={saving}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="">No preference</option>
              <option value="any">Any (Remote, Hybrid, or Onsite)</option>
              <option value="remote">Remote only</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">Onsite</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="onboarding-experience"
              className="block text-sm font-medium text-slate-800"
            >
              Experience level
            </label>
            <select
              id="onboarding-experience"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              disabled={saving}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="">Select level</option>
              <option value="student">Current Student (Internship seeker)</option>
              <option value="fresher">Fresh Graduate (0–1 years)</option>
              <option value="entry_level">Entry-Level Engineer (1–2 years)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => void saveSetup(true)}
          >
            Skip for now
          </Button>
          <Button type="submit" variant="primary" size="lg" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Save &amp; Continue
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </div>
  );
}
