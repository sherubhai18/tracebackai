import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/Feedback';
import { ImageUploader } from '../../components/domain/ImageUploader';

const CATEGORIES = [
  'electronics',
  'laptop',
  'phone',
  'headphones',
  'bag',
  'wallet',
  'keys',
  'documents',
  'accessories',
  'other'
];

export function ReportFoundPage() {
  const navigate = useNavigate();
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('electronics');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [foundAt, setFoundAt] = useState(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [description, setDescription] = useState('');
  const [visibleCharacteristics, setVisibleCharacteristics] = useState('');
  const [custodyNotes, setCustodyNotes] = useState('');
  const [uploadedImage, setUploadedImage] = useState<{
    objectPath: string;
    previewUrl: string | null;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    id: string;
    analysis_status: string;
    matches_generated: number;
  } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!uploadedImage) {
      setError('Please upload a photograph of the found item before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        id: string;
        analysis_status: string;
        matches_generated: number;
      }>('/api/v1/reports/found', {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: {
          item_name: itemName.trim() || null,
          category,
          brand: brand.trim() || null,
          colour: colour.trim() || null,
          description: description.trim(),
          visible_characteristics: visibleCharacteristics.trim() || null,
          found_location: foundLocation.trim(),
          found_at: new Date(foundAt).toISOString(),
          image_path: uploadedImage.objectPath,
          custody_notes: custodyNotes.trim() || null
        }
      });

      setCreatedResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit found item report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalLayout
      portal="user"
      title="Report a Found Item"
      subtitle="Found someone’s belonging? Log visible details and safe custody notes to help reunite it."
    >
      {error && (
        <div className="mb-5">
          <ErrorBanner message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {createdResult ? (
        <Card className="mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-[#241A3A]">Found Item Report Submitted</h2>
          <p className="mt-2 text-sm text-[#64748B]">
            Thank you!{' '}
            {createdResult.analysis_status === 'completed'
              ? 'Gemini analysed the found item photo and searched active lost reports.'
              : 'Your report is persisted and matching ran using your description.'}
          </p>
          <div className="mt-4 rounded-xl bg-[#F7F5FF] p-4 text-sm text-[#241A3A]">
            <strong>{createdResult.matches_generated}</strong> candidate match(es) identified.
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => navigate('/app/matches')}>
              View AI Matches <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="secondary" onClick={() => navigate('/app/my-reports')}>
              Go to My Reports
            </Button>
          </div>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Card className="p-6">
              <h2 className="text-base font-semibold text-[#241A3A]">Found Item Details</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="foundItemName" className="block text-sm font-medium text-[#241A3A]">
                    Item Name / Label
                  </label>
                  <input
                    id="foundItemName"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Silver Laptop"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="foundCategory" className="block text-sm font-medium text-[#241A3A]">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="foundCategory"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] bg-white px-3.5 text-sm capitalize focus:border-[#6D3BE8] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="foundBrand" className="block text-sm font-medium text-[#241A3A]">
                    Brand (if visible)
                  </label>
                  <input
                    id="foundBrand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="HP, Apple, Sony..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="foundColour" className="block text-sm font-medium text-[#241A3A]">
                    Colour
                  </label>
                  <input
                    id="foundColour"
                    value={colour}
                    onChange={(e) => setColour(e.target.value)}
                    placeholder="Silver, Black..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="foundLocation"
                    className="block text-sm font-medium text-[#241A3A]"
                  >
                    Found Location <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="foundLocation"
                    required
                    minLength={2}
                    value={foundLocation}
                    onChange={(e) => setFoundLocation(e.target.value)}
                    placeholder="College Cafeteria Entrance"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="foundAt" className="block text-sm font-medium text-[#241A3A]">
                    Date &amp; Time Found <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="foundAt"
                    type="datetime-local"
                    required
                    value={foundAt}
                    onChange={(e) => setFoundAt(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="foundDescription"
                    className="block text-sm font-medium text-[#241A3A]"
                  >
                    Visible Description <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="foundDescription"
                    required
                    minLength={5}
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe visible details (e.g., silver laptop found near entrance with a blue corner sticker)."
                    className="mt-1.5 w-full rounded-xl border border-[#EAE4FA] p-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="foundVisibleTraits"
                    className="block text-sm font-medium text-[#241A3A]"
                  >
                    Visible Markings / Condition
                  </label>
                  <input
                    id="foundVisibleTraits"
                    value={visibleCharacteristics}
                    onChange={(e) => setVisibleCharacteristics(e.target.value)}
                    placeholder="e.g., Minor wear on corners, protective sleeve"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="custodyNotes" className="block text-sm font-medium text-[#241A3A]">
                    Custody / Storage Notes (Protected)
                  </label>
                  <input
                    id="custodyNotes"
                    value={custodyNotes}
                    onChange={(e) => setCustodyNotes(e.target.value)}
                    placeholder="Handed to Campus Security Help Desk · protected from public cards"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <ImageUploader
              reportType="found"
              value={uploadedImage}
              onUploaded={setUploadedImage}
              onError={setError}
            />

            <Card className="p-5" lavender>
              <div className="flex items-start gap-2.5 text-xs text-[#64748B]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6D3BE8]" />
                <span>
                  Custody notes and your account details are protected. Claimants must pass private
                  ownership verification and admin approval before handover.
                </span>
              </div>
              <Button
                type="submit"
                className="mt-5 w-full"
                size="lg"
                loading={submitting}
                disabled={!uploadedImage}
              >
                {submitting ? 'Submitting & Analysing...' : 'Submit Found Report'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </Button>
            </Card>
          </div>
        </form>
      )}
    </PortalLayout>
  );
}
