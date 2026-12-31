"use client";

import { useState, type ChangeEvent } from "react";
import { BRANDING_IMAGE_MAX_BYTES, BRANDING_IMAGE_TYPES } from "@maple/core";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import { brandingImageUrl } from "@/lib/brand";
import { Button, FormField, Input, useToast } from "@/components/ui";

/**
 * A supporter's page photo. It goes into the organization's public image folder, named for the
 * supporter's own account ({org}/s-{user}-{random}); the storage rules allow nothing else.
 */
export function PhotoUpload({ orgId, userId, value, onChange, name }: { orgId: string; userId: string; value: string | null; onChange: (path: string | null) => void; name: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!(BRANDING_IMAGE_TYPES as readonly string[]).includes(file.type)) return toast({ type: "error", title: "Not uploaded", description: "Use a PNG, JPEG or WebP photo." });
    if (file.size > BRANDING_IMAGE_MAX_BYTES) return toast({ type: "error", title: "Not uploaded", description: "Use a photo under 2 MB." });
    setBusy(true);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${orgId}/s-${userId}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}.${ext}`;
    const { error } = await createSupabaseBrowser().storage.from("branding").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setBusy(false);
    if (error) return toast({ type: "error", title: "Not uploaded", description: "The photo did not upload. Please try again." });
    onChange(path);
  }
  const url = brandingImageUrl(value);
  return (
    <FormField id="photo" label="Photo" optional help="A photo of you, or of the pet you are walking for. PNG, JPEG or WebP, under 2 MB.">
      {(f) => (
        <div className="flex flex-wrap items-center gap-3">
          {url && (
            // eslint-disable-next-line @next/next/no-img-element -- the supporter's own upload
            <img src={url} alt={`Photo for ${name || "your page"}`} className="size-16 rounded-pill object-cover" />
          )}
          <Input {...f} type="file" accept={BRANDING_IMAGE_TYPES.join(",")} onChange={upload} disabled={busy} />
          {value && (
            <Button type="button" variant="secondary" size="small" onClick={() => onChange(null)}>
              Remove photo
            </Button>
          )}
        </div>
      )}
    </FormField>
  );
}
