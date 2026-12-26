# Kod Sözlüsü: Niyet

> **Durum:** Onaylandı, 26 Aralık 2026.

## Neden

Kodu artık çoğunlukla AI'a yazdırıyorum. Testler geçince de tam anlamadan gönderdiğim oluyor. Sonra biri "burası neden böyle?" diye sorunca açıklayamıyorum.

AI'a sormak bunu çözmüyor: cevabı AI'ın bilmesi, benim bildiğim anlamına gelmiyor. Üstelik AI kendi cevabında da yanılabiliyor.

## Ne

Kod Sözlüsü, AI'ın yazdığı değişikliği göndermeden önce beni kısa bir sözlüye alır. **Soruyu AI sorar, doğru cevabı kodun gerçekten çalıştırılması belirler.**

Örnek: "Bu `<` işareti `<=` olursa testler kırılır mı?" Ben tahmin ederim, araç değişikliği kapalı bir ortamda dener ve gerçek sonucu gösterir.

## Kim için

- **Önce ben:** AI ile kod yazarken, her gün.
- **Sonra** AI'a kod yazdıran bütün geliştiriciler.

## Ne yapmalı

1. **Geliştirirken devreye girmeli.** Kod gönderilmeden önce kısa bir sözlü önermeli. Atlanabilmeli, işi zorla durdurmamalı.
2. **Kendi ortamımı bağlayabilmeliyim.** Bilgisayarıma kurduğum küçük bir bağlayıcı kodu orada çalıştırır, canlı site sınavı ve analizi gösterir.
3. **GitHub linki verebilmeliyim.** Bir depo, PR ya da commit linkinden sözlü başlatabilmeliyim. Neyin sorulacağını ben seçmeliyim: commit, PR, projenin bir bölümü ya da göndermediğim değişiklik.
4. **Hazır projelerle denenebilmeli.** Siteye ilk kez gelen biri hiçbir şey kurmadan ve anahtar girmeden örnek bir sözlüye girebilmeli.
5. **Dile bağlı olmamalı.** Tek komutla çalışan testi olan her projede çalışmalı. Hangi dillerde gerçekten denendiği README'de açıkça yazmalı.
6. **Sorulunca anlatabilmemi sağlamalı.** Biri "Excel nasıl yükleniyor, parçalı mı gidiyor, indirirken sınırımız ne?" diye sorunca cevap verebilmeliyim. Önce ben anlatmalıyım, sonra cevabı koddaki yeriyle görmeliyim. Cevaplar sonra da açıp bakabileceğim bir yerde durmalı.
7. **Yalnızca kanıtlanmış soru sormalı.** Çalışmayan, sonucu her seferinde değişen ya da fark yaratmayan soru bana hiç gösterilmemeli.
8. **Sözlüyü analiz etmeli.** Grafiklerle: zamanla gelişim, güçlü ve zayıf konular, en çok yanıldığım dosyalar, emin olup yanıldığım sorular.
9. **Zayıf konularımı hatırlamalı** ve onları sonra yeniden sormalı.
10. **Testlerimin açığını da göstermeli.** Bir değişikliği hiçbir test yakalamıyorsa bunu söylemeli.

## Kapsam dışı

- Kodu düzeltmek ya da benim yerime yazmak
- Çalışanları sıralamak, not vermek ya da yöneticiye rapor üretmek
- "Daha iyi geliştirici yapar" iddiası: bunu kanıtlayacak kadar uzun bir ölçümümüz yok
- Testi olmayan projelerde test açığı bulmak (diğer sorular orada da çalışır)

## Güvenlik ve gizlilik

- Sınanan kod yalnızca ağı kapalı, süresi ve belleği sınırlı bir ortamda çalışır.
- Soru üretmek için değişen kod parçası AI modeline gönderilir. Araç bunu ilk kullanımda açıkça söyler ve onay ister. Şirket kodu, izin olmadan sınanmamalıdır.
- API anahtarı yalnızca kullanıcının kendi ortamında durur. Depoda anahtar, şirket ya da müşteri verisi bulunmaz.

## Başarıyı nasıl ölçeriz

| Ölçüt                                                                                             | Hedef                                                |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Cevap anahtarı:** yalnız AI'ın verdiği cevaplar ile çalıştırılarak bulunanların karşılaştırması | AI'ın hata oranı en az 100 soruda ölçülüp yayımlanır |
| **Geçersiz soru:** kullanıcıya gösterilenler içinde                                               | 0                                                    |
| **Dil:** gerçek açık kaynak projelerde baştan sona çalışma                                        | En az 3 dil                                          |
| **Kurulum:** başkasının bilgisayarında                                                            | Tek komut                                            |
| **Güvenlik:** kapalı ortamdan çıkma ve soruyu yönlendirme denemeleri                              | Hepsi engellenir, sonuç yayımlanır                   |
| **Kendi kullanımım:** bu projenin kodunda ilk ve son sözlü puanım                                 | Yayımlanır; tek kişilik olduğu açıkça yazılır        |

**27 Aralık 2026 itibarıyla:** Cevap anahtarı 90 geçerli değişiklikte ölçüldü, AI 4'ünde yanıldı; 100 hedefine 10 eksik. Üç dilde (JavaScript, Python, Go) gerçek projelerle çalıştı. Güvenlik denemesi, başkasının bilgisayarında kurulum ve kendi puanım henüz yok. Ayrıntı: [PROGRESS.md](PROGRESS.md#8-ölçümler).

## İlk kanıt

Küçük bir ön denemede iki model, üç açık kaynak JavaScript kütüphanesi için 30'ar soru ve cevap yazdı. Cevaplar gerçekten çalıştırılınca güçlü modelin 4, küçük modelin 12 cevabı yanlış çıktı. Küçük modelin 4 sorusu da hiç çalışmadı. Örneklem küçük; asıl ölçüm ürünle yapılacak.
