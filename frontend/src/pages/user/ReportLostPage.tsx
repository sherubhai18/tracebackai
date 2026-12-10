import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Lock, Sparkles } from 'lucide-react';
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

export function ReportLostPage() {
  const navigate = useNavigate();
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('electronics');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [lastSeenLocation, setLastSeenLocation] = useState('');
  const [lastSeenAt, setLastSeenAt] = useState(() => {
    const d = new Date(Date.now() - 2 * 3600 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [description, setDescription] = useState('');
  const [visibleCharacteristics, setVisibleCharacteristics] = useState('');
  const [distinctiveMarks, setDistinctiveMarks] = useState('');
  const [stickersText, setStickersText] = useState('');
  const [accessories, setAccessories] = useState('');
  const [privateDescription, setPrivateDescription] = useState('');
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
      setError('Please upload a photograph of the lost item before submitting.');
      return;
    }

    const isoDate = new Date(lastSeenAt).toISOString();
    const stickers = stickersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const privateClues: Record<string, unknown> = {};
    if (distinctiveMarks.trim()) privateClues.distinctive_marks = distinctiveMarks.trim();
    if (stickers.length > 0) privateClues.stickers = stickers;
    if (accessories.trim()) privateClues.accessories = accessories.trim();
    if (privateDescription.trim()) privateClues.private_description = privateDescription.trim();

    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await apiRequest<{
        id: string;
        analysis_status: string;
        matches_generated: number;
      }>('/api/v1/reports/lost', {
        method: 'POST',
        idempotencyKey,
        body: {
          item_name: itemName.trim(),
          category,
          brand: brand.trim() || null,
          colour: colour.trim() || null,
          description: description.trim(),
          visible_characteristics: visibleCharacteristics.trim() || null,
          last_seen_location: lastSeenLocation.trim(),
          last_seen_at: isoDate,
          image_path: uploadedImage.objectPath,
          private_clues: Object.keys(privateClues).length > 0 ? privateClues : undefined
        }
      });

      setCreatedResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit lost item report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalLayout
      portal="user"
      title="Report a Lost Item"
      subtitle="Provide item details and private ownership clues. Gemini will analyse your photo and search for candidate matches."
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
          <h2 className="mt-4 text-xl font-bold text-[#241A3A]">Lost Item Report Submitted</h2>
          <p className="mt-2 text-sm text-[#64748B]">
            {createdResult.analysis_status === 'completed'
              ? 'Gemini AI analysis completed and candidate matching ran automatically.'
              : 'Your report was saved safely. AI image analysis can be retried from My Reports if needed.'}
          </p>
          <div className="mt-4 rounded-xl bg-[#F7F5FF] p-4 text-sm text-[#241A3A]">
            <strong>{createdResult.matches_generated}</strong> potential match(es) detected so far.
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
              <h2 className="text-base font-semibold text-[#241A3A]">Item Details</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="itemName" className="block text-sm font-medium text-[#241A3A]">
                    Item Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="itemName"
                    required
                    minLength={2}
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Silver HP Laptop"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="category" className="block text-sm font-medium text-[#241A3A]">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="category"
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
                  <label htmlFor="brand" className="block text-sm font-medium text-[#241A3A]">
                    Brand
                  </label>
                  <input
                    id="brand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="HP, Apple, Sony..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="colour" className="block text-sm font-medium text-[#241A3A]">
                    Colour
                  </label>
                  <input
                    id="colour"
                    value={colour}
                    onChange={(e) => setColour(e.target.value)}
                    placeholder="Silver, Matte Black..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lastSeenLocation"
                    className="block text-sm font-medium text-[#241A3A]"
                  >
                    Last Seen Location <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="lastSeenLocation"
                    required
                    minLength={2}
                    value={lastSeenLocation}
                    onChange={(e) => setLastSeenLocation(e.target.value)}
                    placeholder="College Library, Block A"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lastSeenAt" className="block text-sm font-medium text-[#241A3A]">
                    Date &amp; Time Lost <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="lastSeenAt"
                    type="datetime-local"
                    required
                    value={lastSeenAt}
                    onChange={(e) => setLastSeenAt(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="description" className="block text-sm font-medium text-[#241A3A]">
                    Public Description <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="description"
                    required
                    minLength={5}
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the item, where it was left, and general appearance (avoid putting secret passcodes here)."
                    className="mt-1.5 w-full rounded-xl border border-[#EAE4FA] p-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="visibleTraits"
                    className="block text-sm font-medium text-[#241A3A]"
                  >
                    Visible Characteristics
                  </label>
                  <input
                    id="visibleTraits"
                    value={visibleCharacteristics}
                    onChange={(e) => setVisibleCharacteristics(e.target.value)}
                    placeholder="e.g., Silver lid, black rubber feet, 14-inch screen"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
              </div>
            </Card>

            <Card className="p-6" lavender>
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#6D3BE8]">
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#241A3A]">
                    Private Verification Details
                  </h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Stored separately from public report fields and{' '}
                    <strong>never shown to finders or public match cards</strong>. Used solely during
                    ownership verification.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="distinctiveMarks"
                    className="block text-xs font-semibold text-[#241A3A]"
                  >
                    Private Marks / Scratches
                  </label>
                  <input
                    id="distinctiveMarks"
                    value={distinctiveMarks}
                    onChange={(e) => setDistinctiveMarks(e.target.value)}
                    placeholder="Small scratch near left hinge"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="stickers" className="block text-xs font-semibold text-[#241A3A]">
                    Stickers / Decals (comma separated)
                  </label>
                  <input
                    id="stickers"
                    value={stickersText}
                    onChange={(e) => setStickersText(e.target.value)}
                    placeholder="Blue NIAT sticker on top right"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="accessories"
                    className="block text-xs font-semibold text-[#241A3A]"
                  >
                    Accessories / Contents Inside
                  </label>
                  <input
                    id="accessories"
                    value={accessories}
                    onChange={(e) => setAccessories(e.target.value)}
                    placeholder="Black USB-C dongle inside sleeve"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="privateDesc"
                    className="block text-xs font-semibold text-[#241A3A]"
                  >
                    Other Owner-Only Proof Detail
                  </label>
                  <input
                    id="privateDesc"
                    value={privateDescription}
                    onChange={(e) => setPrivateDescription(e.target.value)}
                    placeholder="Lock screen wallpaper / engraving"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
                  />
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <ImageUploader
              reportType="lost"
              value={uploadedImage}
              onUploaded={setUploadedImage}
              onError={setError}
            />

            <Card className="p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#6D3BE8]">
                <Sparkles className="h-4 w-4" />
                What happens after submission
              </div>
              <ol className="mt-2.5 space-y-1.5 text-xs text-[#64748B]">
                <li>1. Your photo is stored securely in a private bucket.</li>
                <li>2. Gemini extracts structured item attributes server-side.</li>
                <li>3. Candidate found reports are ranked with transparent signals.</li>
              </ol>
              <Button
                type="submit"
                className="mt-5 w-full"
                size="lg"
                loading={submitting}
                disabled={!uploadedImage}
              >
                {submitting ? 'Submitting & Analysing...' : 'Submit Lost Report'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </Button>
            </Card>
          </div>
        </form>
      )}
    </PortalLayout>
  );
}
