import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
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

export function ProfilePage() {
  const { user, profile, profileLoading, profileError, updateProfileData } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('');
  const [preferredJobTypes, setPreferredJobTypes] = useState<JobTypeOption[]>([]);
  const [locationsText, setLocationsText] = useState('');
  const [remotePreference, setRemotePreference] = useState<RemotePreference>('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSaving(true);

    try {
      const parsedLocations = locationsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await updateProfileData({
        displayName,
        targetRole,
        experienceLevel,
        preferredJobTypes,
        preferredLocations: parsedLocations,
        remotePreference,
      });

      setSaveMessage('Profile updated in Cloud Firestore.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setSaving(false);
    }
  }

  if (profileLoading) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading your private profile...</span>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Profile</h1>
        <p className="text-sm text-slate-600">
          Stored privately under <span className="font-mono text-xs">users/{user?.uid}</span> in
          Cloud Firestore. Only your verified account can read or update this document.
        </p>
      </header>

      {profileError && (
        <NoticeBanner variant="error" title="Firestore profile error">
          {profileError}
        </NoticeBanner>
      )}

      {saveMessage && (
        <NoticeBanner variant="success" title="Saved">
          {saveMessage}
        </NoticeBanner>
      )}

      {saveError && (
        <NoticeBanner variant="error" title="Update failed">
          {saveError}
        </NoticeBanner>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500">Account email</p>
          <p className="text-sm font-medium text-slate-900">{profile?.email || user?.email}</p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Verified email</span>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <FormField
          id="profile-display-name"
          label="Full name"
          maxLength={80}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          disabled={saving}
          required
        />

        <FormField
          id="profile-target-role"
          label="Target role"
          placeholder="e.g., Software Development Engineer Intern"
          maxLength={100}
          value={targetRole}
          onChange={(e) => setTargetRole(e.target.value)}
          disabled={saving}
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Preferred job types</legend>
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
          id="profile-locations"
          label="Preferred locations"
          placeholder="e.g., Bengaluru, Hyderabad, Pune"
          hint="Comma-separated list (up to 10 locations)."
          value={locationsText}
          onChange={(e) => setLocationsText(e.target.value)}
          disabled={saving}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="profile-experience" className="block text-sm font-medium text-slate-800">
              Experience level
            </label>
            <select
              id="profile-experience"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              disabled={saving}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="">Not specified</option>
              <option value="student">Current Student</option>
              <option value="fresher">Fresh Graduate</option>
              <option value="entry_level">Entry-Level Engineer</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-remote" className="block text-sm font-medium text-slate-800">
              Remote preference
            </label>
            <select
              id="profile-remote"
              value={remotePreference}
              onChange={(e) => setRemotePreference(e.target.value as RemotePreference)}
              disabled={saving}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="">No preference</option>
              <option value="any">Any</option>
              <option value="remote">Remote only</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">Onsite</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 pt-4">
          <Button type="submit" variant="primary" size="lg" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}
