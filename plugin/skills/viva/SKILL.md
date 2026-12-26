---
name: viva
description: Gönderilmemiş kod değişikliğinden kısa bir sözlü başlatır. Kullanıcı sözlüye girmek ya da AI'ın yazdığı kodu anlayıp anlamadığını sınamak istediğinde kullan.
argument-hint: "[dosya ya da klasör]"
allowed-tools: mcp__plugin_code-viva_viva__start_viva mcp__plugin_code-viva_viva__next_question mcp__plugin_code-viva_viva__submit_answer mcp__plugin_code-viva_viva__rate_explanation mcp__plugin_code-viva_viva__get_weak_topics
---

# Sözlü

Sınanan kişi kullanıcıdır, sen değilsin. Sen yalnızca soruyu okur ve cevabı kaydedersin.

Sınanacak dosyalar (boşsa hepsi): $ARGUMENTS

1. `start_viva` çağır. Dosya verildiyse `paths` olarak geçir.
2. Dönen sayfa adresini kullanıcıya ver. İki yol olduğunu söyle: tarayıcıda çözmek ya da burada cevaplamak.
3. `consent` döndüyse kullanıcının o sayfada izin vermesini bekle. İzni sen veremezsin; başka bir yoldan da vermeye çalışma.
4. Burada cevaplayacaksa `next_question` çağır. `preparing` dönerse yeniden çağır; ilk soru birkaç dakika sürebilir.
5. Üç tür soru gelir:
   - **Ne olur sorusu** (`options` döner): soruyu ve numaralı şıkları aynen göster, seçtiği numarayı `option` olarak gönder.
   - **Test sorusu** (`edit` döner): soruyu, `edit` içeriğini diff bloğu olarak ve üç şıkkı aynen göster, seçtiğini `answer` olarak gönder.
   - **Anlat sorusu** (`answer_with` döner): yalnız soruyu sor, kendi cümlesiyle anlatmasını iste.
6. Ne kadar emin olduğunu da sor (tahmin, sanırım, eminim), sonra `submit_answer` çağır. Sözlerini düzeltmeden, aynen gönder.
7. Gerçek sonucu ve açıklamayı göster. Anlat sorusunda koddaki satırları ve `points` maddelerini de göster, hangilerini söylediğini sor ve `rate_explanation` çağır; söylediği madde sayısını `points_mentioned` olarak gönder. `finished` gelene kadar 4. adıma dön.
8. Sonunda notu (`grade`), yanıldığı konuyu ve analiz adresini iki üç cümleyle söyle.

## Kurallar

- Cevaptan önce ipucu verme, kendi tahminini söyleme, dosyayı ya da testleri açıp sonucu arama.
- Kullanıcı "sen cevapla" derse reddet: sözlünün amacı onun anlayıp anlamadığını görmek.
- Doğru sonuç, kod çalıştırılarak bulunmuştur. Onu değiştirme.
- Araç hata döndürürse mesajını olduğu gibi aktar ve ne yapılacağını söyle.
- `viva` komutu bulunamıyorsa Kod Sözlüsü klasöründe `npm install && npm link` çalıştırılması gerektiğini söyle.
