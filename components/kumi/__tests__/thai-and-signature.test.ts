import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/stores/settings-store';
import { migrateAttachmentKeywordsDefault } from '@/stores/settings-migrations';
import { HINDI_ATTACHMENT_KEYWORDS_KUMI, THAI_ATTACHMENT_KEYWORDS_KUMI } from '@/stores/settings-state';

const words = () => useSettingsStore.getState().attachmentReminderKeywords;
const reminds = (text: string) => words().some((kw) => text.toLowerCase().includes(kw.toLowerCase()));

describe('Kumi: Thai and Hindi attachment reminder and signature above the quote', () => {
  beforeEach(() => useSettingsStore.getState().resetToDefaults());

  it.each(['รบกวนดูไฟล์แนบครับ', 'ส่งเอกสารแนบมาให้แล้วค่ะ', 'ตามไฟล์ที่ส่งไปเมื่อวาน', 'ผมแนบไฟล์ใบเสนอราคามาด้วย', 'कृपया संलग्न फ़ाइल देखें।', 'इनवॉइस अटैच कर दिया है।', 'Please see attached'])('reminds on "%s"', (text) => {
    expect(reminds(text)).toBe(true);
  });
  it.each(['เราเป็นเพื่อนกันแนบแน่น', 'ขอบคุณมากครับ พรุ่งนี้เจอกัน', 'धन्यवाद, कल मिलते हैं।'])('stays quiet on "%s"', (text) => {
    expect(reminds(text)).toBe(false);
  });

  it('gives Thai to a user who kept the built-in list, not to one who changed it', () => {
    const old = words().filter((k) => ![...THAI_ATTACHMENT_KEYWORDS_KUMI, ...HINDI_ATTACHMENT_KEYWORDS_KUMI].includes(k));
    const kept: Record<string, unknown> = { attachmentReminderKeywords: [...old], explicitSettings: [] };
    migrateAttachmentKeywordsDefault(kept);
    expect(kept.attachmentReminderKeywords).toEqual(words());
    const own: Record<string, unknown> = { attachmentReminderKeywords: [...old], explicitSettings: ['attachmentReminderKeywords'] };
    migrateAttachmentKeywordsDefault(own);
    expect(own.attachmentReminderKeywords).toEqual(old);
  });

  it('gives Hindi to a user who kept the list from before it', () => {
    const old = words().filter((k) => !HINDI_ATTACHMENT_KEYWORDS_KUMI.includes(k));
    const kept: Record<string, unknown> = { attachmentReminderKeywords: [...old], explicitSettings: [] };
    migrateAttachmentKeywordsDefault(kept);
    expect(kept.attachmentReminderKeywords).toEqual(words());
  });

  it('puts the signature above the quote unless the user picked below', () => {
    expect(useSettingsStore.getState().signaturePosition).toBe('above_quote');
    const never: Record<string, unknown> = { signaturePosition: 'below_quote', explicitSettings: [] };
    migrateAttachmentKeywordsDefault(never);
    expect(never.signaturePosition).toBe('above_quote');
    const picked: Record<string, unknown> = { signaturePosition: 'below_quote', explicitSettings: ['signaturePosition'] };
    migrateAttachmentKeywordsDefault(picked);
    expect(picked.signaturePosition).toBe('below_quote');
  });
});
