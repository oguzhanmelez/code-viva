# İlerleme

**Şu an:** Site iki dilde yayında: https://kod-sozlusu.onrender.com. AI'ın tahminleri 90 değişiklikte ölçüldü, 4'ü yanlış. Türkçe ve İngilizce tanıtım videosu YouTube'da, README iki dilde.
**Sıradaki iş:** güvenlik denemesi, son yayın ve teslim. Son tarih 28 Aralık 2026.

## 1. Mimari

Tek web uygulaması, iki çalışma yeri:

|                        | Canlı site                                            | Kendi bilgisayarın (bağlayıcı)                 |
| ---------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| **Kim için**           | Hemen denemek isteyen, GitHub linki veren             | Günlük geliştirme                              |
| **Ne sınanır**         | Hazır projeler, herkese açık GitHub deposu ya da PR'ı | Bilgisayardaki proje, gönderilmemiş değişiklik |
| **Uygulama nerede çalışır** | Render (Docker kapsayıcısı) | Arka plan süreci |
| **Kod nerede çalışır** | Vercel Sandbox (yalıtılmış sanal makine, ağ kapalı)   | Docker (ağ kapalı)                             |
| **Veri**               | Neon Postgres                                         | PGlite (bilgisayardaki dosya)                  |
| **AI anahtarı**        | Sunucu ortam değişkeni                                | Kullanıcının `.env` dosyası                    |

Bağlayıcı aynı arayüzü kullanıcının bilgisayarında açar. Kod orada çalışır; soru üretmek için yalnızca değişen parça ve ilgili kod, onayla AI modeline gider. Canlı siteye hiçbir şey göndermez; puanları aktaran eşleme kodu yapılmadı.

### Bir sözlünün akışı

1. **Değişikliği topla:** diff, çevresindeki kod, ilgili testler.
2. **Temel koşu:** testler değişiklik yapılmadan geçmeli ve kararlı olmalı. Değilse test sorusu sorulmaz, nedeni söylenir; diğer sorular sürer.
3. **Soru üret:** agent kodu okur, küçük bir değişiklik önerir, sandbox'ta dener.
4. **Kapı (kod karar verir):** değişiklik uygulanıyor mu, sonuç tekrarlanıyor mu, gerçekten fark var mı? Geçemeyen soru elenir.
5. **Cevapla:** kullanıcı cevabını ve ne kadar emin olduğunu seçer.
6. **Göster:** gerçek sonuç, kırılan test, kısa açıklama. "Anlat" sorusunda cevap ve dayandığı satırlar.
7. **Hatırla:** konu puanı güncellenir, zayıf konu sonra yeniden sorulur.

### Soru türleri

| Tür | Hükmü ne verir | Nerede sorulur |
| --- | --- | --- |
| **Ne olur?** Kod şu durumda ne yapar? | Projenin kodunu çalıştıran programın çıktısı | Kapalı ortamda kurulabilen proje |
| **Testler görür mü?** (test açığı) | Testlerin gerçek sonucu | Testleri geçen proje |
| **Anlat** | Geliştirici, koddaki satırlarla karşılaştırır | Her proje |

İlk iki tür "anlamadan gönderiyorum" derdini sınar. **"Sorulunca açıklayamıyorum" derdini "Anlat" soruları sınar:**

| "Anlat" sorusu | Örnek |
| --- | --- |
| **Nasıl yaptık?** (her sözlüde zorunlu, ilk sırada) | "Kayıtları sayfa sayfa mı getiriyoruz, yoksa hepsini birden mi?" |
| Sınır ne? | "İndirirken satır ya da boyut sınırı var mı, aşılınca ne olur?" |
| Neden böyle? | "Neden doğrudan belleğe okunmuyor?" |

1. Soruyu AI, bir iş arkadaşının soracağı gibi yazar.
2. Geliştirici önce kendi cümlesiyle anlatır; o yazmadan cevap gösterilmez.
3. Sonra cevap, koddaki ilgili satırlarla gösterilir. Satırların dosyada gerçekten bulunduğunu kod denetler; bulunmayan satıra dayanan soru elenir.
4. Sınır gibi denenebilen iddia, küçük bir programla kapalı ortamda çalıştırılır. Çalıştırılamayan cevap "kanıtlandı" diye gösterilmez.
5. AI, anlatımda hangi maddelerin geçtiğini ön işaretler ve eksik kalana kısa bir gerekçe yazar. Son işareti geliştirici koyar; AI puan vermez.

Denenecek diller: **JavaScript/TypeScript, Python, Go.** Diğer projeler için `viva.json` içinde Docker imajı ve test komutu yazılır.

### Analiz ekranı

- Zamanla puan grafiği
- Konu haritası: sınır koşulları, durum, hata yönetimi, eşzamanlılık, veri akışı
- Sorulunca anlatabiliyor musun: nasıl, sınırı ne, neden
- "Emindim ama yanıldım" grafiği: eminlik ile doğruluk karşılaştırması
- En çok yanılınan dosyalar (yalnızca bilgisayarda)
- Hiçbir testin yakalamadığı değişiklikler
- Sıradaki tekrarlar

## 2. Teknolojiler ve nedenleri

Sürüm ve kotalar 26 Aralık 2026'da resmî kaynaktan kontrol edildi.

| Seçim                              | Neden                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| **TypeScript, React + Vite, Hono** | Aynı arayüz ve API hem canlıda hem bağlayıcıda çalışır                                |
| **Vercel Sandbox** | Ücretsiz planında yalıtılmış sanal makine var: ayda 5 saat işlemci, aynı anda 10 makine |
| **Render** | `git` ve dakikalar süren iş için sürekli açık süreç; ücretsiz planı var |
| **Neon + PGlite + Drizzle**        | İkisi de Postgres; tek şema iki yerde kullanılır. Neon'un ücretsiz planı kart istemez |
| **Docker**                         | Mac, Windows ve Linux'ta kapalı ortam                                                 |
| **AI SDK + OpenRouter**            | Tek anahtarla değiştirilebilir model                                                  |
| **MCP TypeScript SDK v2**          | Claude Code ve benzeri araçlardan sözlü başlatmak için                                |
| **Vitest**                         | Ürünün kendi testleri                                                                 |
| **HyperFrames / brag**             | Program belgesinin istediği video                                                     |

## 3. Kurs konuları

| Alan           | Konu                               | Nerede                                                              |
| -------------- | ---------------------------------- | ------------------------------------------------------------------- |
| Context        | System prompt, context engineering | Soru agent'ına yalnızca ilgili kod ve test verilir, bütçesi ölçülür |
| Context        | Hafıza                             | Zayıf konular ve tekrar takvimi                                     |
| Action         | Agent, tool                        | Soru agent'ı: `read_file`, `search_code`, `try_mutation`, `check_claim` |
| Action         | MCP, Skill                         | `start_viva`, `submit_answer`, `get_weak_topics`; `/viva` Skill'i   |
| Control        | Hook                               | `git push` öncesi sözlü önerisi (durdurmaz)                         |
| Control        | Harness, guardrail                 | Doğrulama kapısı, adım ve çağrı sınırı                              |
| Control        | Observability                      | Her soru için trace, token, süre                                    |
| **Derinleşen** | **Evaluation**                     | 100+ soruluk, puan üreten eval harness'ı                            |

## 4. Adımlar

Her adım kendi testiyle biter; sonraki adım ondan sonra başlar.

- [x] **1. İskelet:** depo, `AGENTS.md`, README taslağı, `.env.example`, gizli bilgi hook'u, CI dosyası. *CI, GitHub'da her yüklemede çalışıyor*
- [x] **2. Çekirdek:** değişikliği uygulama, Docker'da çalıştırma, doğrulama kapısı. *Kanıt: JavaScript, Python ve Go'da sonucu önceden bilinen dörder değişiklik doğru sınıflandırıldı*
- [x] **3. Soru agent'ı:** context seçimi, tool'lar, sınırlar, trace. *Kanıt: üç gerçek projede çalıştı, sahte modelle birim testleri var*
- [x] **4. Eval harness'ı:** AI'ın cevabı ile çalıştırılan sonuç; ilk taban puan. *Kanıt: 11 açık kaynak dosya, 90 geçerli değişiklik, 4 yanlış tahmin (bölüm 8). 100 hedefine 10 eksik*
- [x] **5. Web uygulaması:** sözlü ekranı, sonuç, analiz grafikleri, hazır projeler. *Kanıt: yayın sürümünde tarayıcıda baştan sona sözlü çözüldü; doğru cevabın önceden gönderilmediğini test denetliyor*
- [x] **6. Bağlayıcı:** tek komut, MCP sunucusu, Skill, hook, isteğe bağlı kendi model adresi. *Kanıt: gerçek süreçler, git ve Docker ile uçtan uca test; model sahte. MCP Inspector ile üç çağrı denendi. Gerçek modelle bu yoldan henüz sözlü yapılmadı*. Eşleme kodu yapılmadı
- [x] **6b. "Anlat" soruları:** nasıl çalışıyor, sınırı ne, neden böyle; koddaki satırlarla kanıt, analizde ayrı görünüm. *Kanıt: gerçek süreç, git ve Docker ile uçtan uca test; model sahte. Gerçek modelin yazdığı "Anlat" sorusunun kalitesi henüz görülmedi*
- [x] **6c. Açılış sahnesi:** kaydırdıkça ilerleyen tek 3B sahne. *Kanıt: masaüstü, telefon boyutu, koyu tema ve sahnesiz hâl tarayıcıda görüldü*
- [x] **6d. Proje bağlama ve kapsam:** GitHub linki ya da klasör; PR, commit, dal, bölüm, gönderilmemiş değişiklik; "Ne olur?" soruları ve "Sorarlarsa". *Kanıt: `quick-lru` ve `zod` gerçek GitHub linkiyle bağlandı; akış gerçek süreç, git ve Docker ile uçtan uca test ediliyor; gerçek modelle bir sözlü hazırlandı (bölüm 8)*
- [x] **6e. Arayüzün ikinci yenilenmesi:** ana sayfanın altı, projeler, proje sayfası, analiz. *Kanıt: masaüstü, telefon boyutu ve koyu temada tarayıcıda görüldü*
- [ ] **6f. Eksik testi yazma ve bildirim:** test açığının altında isteğe bağlı "Testi yaz" düğmesi; sorular hazır olunca bildirim. *Kod bitti. Kanıt: gerçek süreç, git ve Docker ile uçtan uca test, tarayıcıda Türkçe ve İngilizce denendi (model sahte). Gerçek model, hazır projelerdeki 7 kanıtlanmış açığın 7'si için işe yarayan test yazdı. **Denenmeyen:** gerçek işletim sistemi bildirimi, Vercel Sandbox'ta test yazma*
- [ ] **7. Canlı:** GitHub girişi, Vercel Sandbox, kullanım sınırları, Dockerfile. *Kod bitti. Kanıt: kapsayıcı 512 MB bellekle ve gerçek Postgres ile çalıştı, tarayıcıda gezildi; sınırlar aynı anda 40 istekle denendi. Neon ve Vercel Sandbox gerçek hesapla denendi. 26 Aralık'ta Render'da yayına girdi, gerçek GitHub girişi canlıda çalıştı. **Denenmeyen:** canlıda kendi projesinden sözlü*
- [ ] **7b. İngilizce desteği:** arayüz, sunucu mesajları, hazır projelerin soruları, AI'ın yazdığı soru ve cevaplar. *Kod bitti. Kanıt: birim testleri iki dili de denetliyor; ana sayfa, projeler, proje, sözlü, sonuç ve analiz tarayıcıda İngilizce görüldü. **Denenmeyen:** gerçek modelin yazdığı İngilizce sorunun kalitesi. `viva` komutu, MCP ve belgeler Türkçe kaldı*
- [ ] **8. Güvenlik denemesi:** sandbox'tan çıkma, prompt injection, kota tüketme. *Bir açık bulundu ve kapatıldı: `viva.json` ya da `package.json` proje dışına giden bir kısayolsa (symlink) sunucu o dosyayı okuyordu; sonsuz bir dosyaya bağlanırsa sunucuyu çökertebilirdi. Artık korumalı okuma kullanılıyor, testi `tests/unit/project.test.ts` içinde. AI'ın dosya okuma aracının gizli dosyaları reddettiği testle doğrulanıyor. Düzeltmeden sonra 165 birim ve 30 Docker'lı test GitHub'da geçti*
- [ ] **9. Teslim:** temiz klasörde kurulum, README, eval sonucu, video. *Kurulum: GitHub'daki depo boş bir klasöre indirildi, `npm install` 57 saniyede ve sıfır güvenlik uyarısıyla bitti, `npm start` açıldı (yalnız bu Mac'te). README bu denemede düzeltildi: adres, terminalde yazan anahtarla açılmalı. README ve eval sonucu yazıldı. Türkçe (106,5 sn) ve İngilizce (107,5 sn) video hazır: seslendirme, altyazı, müzik ve geçişler var; YouTube'da ([Türkçe](https://youtu.be/t1gK90YsCmI), [İngilizce](https://youtu.be/9_zqGYzHLqI)), yedeği GitHub'daki `video` sürümünde. README'nin İngilizcesi `README.en.md`, ekran görüntüleri İngilizce arayüzden çekildi. İşe yaramayan: videoyu tek seferde üretmek diski doldurdu, dört parça hâlinde üretilip birleştirildi. Canlı ekran kaydı da takılıyordu (analizde saniyede 3-4 kareye düştü); sayfanın saati elle ilerletilip her kare tek tek çekildi. "Anlat" sahnesindeki işaretleri gerçek model koydu, cevabı biz yazdık*

## 5. Riskler

| Risk                                                                 | Önlem                                                                                                                                  |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| OpenRouter bakiyesinin canlı sitede tükenmesi | Anahtara harcama sınırı; kişi başı günlük hak, sitenin günlük ve toplam bütçesi; hazır projelerin soruları önceden üretilir |
| Ucuz model geçersiz ya da kolay soru üretir | Doğrulama kapısı eler; model eval ile seçilir, yalnızca fiyata bakılmaz |
| Yabancı kod çalıştırma                                               | Kurulumdan sonra ağ kapatılır; süre ve bellek sınırı; sandbox'a hiçbir anahtar verilmez                                                |
| Yavaş ya da kararsız testler                                         | Yalnızca ilgili testler, temel koşu, süre sınırı                                                                                       |
| Windows'u deneyememek                                                | README'de "denenmedi" yazar                                                                                                            |
| Model sağlayıcısı kodu saklayabilir | İlk kullanımda uyarı ve onay; OpenRouter'da eğitim izni kapatılır |

## 6. Doğrulanacaklar

- Vercel ücretsiz planının kullanım koşulları (ticari kullanım kısıtı)
- Vercel Sandbox'ın gerçek kurulum süresi ve aylık 5 saatin kaç sözlüye yettiği
- Bilgisayardaki Node 22.18; Vercel Sandbox SDK ve HyperFrames en az 22.19, MCP Inspector 22.23.4 istiyor. Güncelleme gerekir

## 7. Kararlar

| Karar                                                     | Neden                                                  |
| --------------------------------------------------------- | ------------------------------------------------------ |
| Doğru cevabı AI değil, çalışan kod verir                  | Ön denemede AI'ın cevapları yanlış çıktı (aşağıda)     |
| Bağlayıcı canlı siteye kod göndermez, yalnızca puan eşler | Şirket ve kişisel kodun sunucuda durması gereksiz risk |
| Canlıda GitHub linki bağlayıcısız çalışır                 | Vercel Sandbox ücretsiz planda var                     |
| Eşleme kodu yapılmadı | Teslime iki gün kala canlı site ve ölçüm daha önemli |
| Bağlayıcıda model adresi değiştirilebilir | Kodunu dışarı gönderemeyenler yerel ya da şirket içi model kullanabilsin. Doğru cevap yine çalışan koddan gelir; küçük modelin soru ve açıklama kalitesi henüz ölçülmedi |
| Önce Next.js düşünüldü, Vite + Hono seçildi               | Aynı uygulamayı bağlayıcının içine koymak daha kolay   |

### Bağlayıcı

| Karar | Neden |
|---|---|
| Veritabanını tek bir arka plan sunucusu açar; komut, MCP ve tarayıcı ona bağlanır | PGlite aynı klasörü iki süreçten açamıyor. Sunucu iki saat kullanılmazsa kapanır |
| Kod gönderme iznini yalnız tarayıcı sayfası sorar | MCP aracında parametre olsaydı AI kendi kendine izin verebilirdi |
| Sınanan, projenin o anki kopyasıdır | Sorular hazırlanırken geliştirici çalışmaya devam ediyor; kod ile soru birbirini tutmalı |
| "Gönderilmemiş" = son push'tan sonraki commit'ler ve commit edilmemiş kod | Sözlü, başkasının göreceği işin tamamını kapsamalı |
| Hook, dosyanın sözlüye girmiş sürümünü git kimliğiyle tanır | Aynı kod için ikinci kez hatırlatmaz, değişince hatırlatır |
| Yerel sunucu yalnız `localhost` adına cevap verir, sözlü başlatmak anahtar ister | Açık bir web sayfası bilgisayardaki klasörü sınatamasın |
| Eklenti yalnız `viva` komutunu çağırır | Claude Code eklentiyi başka klasöre kopyalıyor; paketler orada bulunmaz |

**Denerken bulunanlar:**

- `viva stop` sunucu kapanmadan dönüyordu; hemen ardından gelen `viva` takılıyordu. Düzeltildi, testi var.
- `viva` izin beklerken `viva stop` yazılınca bekleyen komut sunucuyu yeniden açıyordu. Artık durup nedenini söylüyor, testi var.
- Bellek sınırı 1 GB'tan 2 GB'a çıktı: bu projenin kendi testleri 1 GB'ta öldürülüyordu.
- Docker testleri yan yana koşunca Go'nun süresi uzayıp test kırılıyordu; artık sırayla koşuyor.
- Kapalı ortam her sözlüde paketleri yeniden indiriyor. Yavaş internette kurulum üç dakikayı buldu. Projeler arasında ortak önbellek güvenlik riski olduğu için şimdilik kabul edildi.

### Canlı site

| Karar | Neden |
|---|---|
| Site Vercel'de değil, Render'da bir kapsayıcıda çalışır | Vercel'in ücretsiz işlevleri en çok 300 saniye sürüyor; bir sözlünün yalnız AI kısmı 285 saniye sürdü. `git` de gerekiyor |
| Para, AI'a gitmeden önce ayrılır; sözlü bitince gerçek tutara çevrilir | Sonradan saysaydık aynı anda gelen istekler bütçeyi aşardı |
| Fiyatı gelmeyen AI cevabında ayrılan tutar düşülmez | Faturalanmış olabilir; yanlış tarafa sapmak bütçeyi korur |
| Günlük hak, hesabın kimliğinden üretilen anahtarlı özete bağlı | "Verilerimi sil" yeni hak vermesin, silinen kişinin adı da kalmasın |
| GitHub'dan yalnız kim olduğu öğrenilir, erişim anahtarı saklanmaz | Herkese açık depolar için izin gerekmiyor; saklanmayan anahtar çalınamaz |
| Girişten sonra herkese açık depolar listelenir, ek izin istenmez | Link aramak gereksiz bir adımdı. Bu listeyi GitHub zaten herkese gösteriyor; özel depo, başkasından kopya (fork), boş ve çok büyük depo listeye girmez, link yapıştırma duruyor |
| Girişsiz çözülen sözlüler giriş yapınca hesaba geçer | Denediği şey kaybolmasın |
| Kurulumda yalnız npm ve PyPI adresleri açık, sonra ağ tamamen kapanır; kapanmazsa makine silinir | Yabancı kod internete çıkamasın |
| Sanal makinelere kendi aylık sınırımız var, Vercel anahtarı tek projeye yetkili | Aynı Vercel hesabında başka bir site de var; kotayı doldurmak ya da anahtarı sızdırmak onu etkilememeli |
| Vercel Sandbox'ta Go çalıştırılmaz, Go projesine yalnız okuma soruları sorulur | Hazır makinelerde Go yok |
| İki dil kodda yan yana durur: `say("Türkçe", "English")` | Ayrı çeviri dosyasında eksik kalan metin fark edilmez; böyle iki dil birlikte değişir |
| Dil çerezde tutulur, değişince sayfa yenilenir | Sunucu da aynı dilde cevap versin; sözlüler sunucuda durduğu için yenilemede bir şey kaybolmaz |
| Sözlü, hazırlandığı dilde kalır | Sonradan çevirmek için AI'a yeniden sormak gerekir; o cevap denetlenmemiş olur |
| Hazır soruların çevirisi ayrı dosyada, sonuçlar tek yerde | Çeviri ölçülmüş sonucu değiştiremesin; testi var |
| Bir proje listeden çıkarılabilir; onay sorulmaz, "Geri al" vardır | Yalnız liste kaydı silinir, koda dokunulmaz. Sözlüler aynı kimliğe bağlı kalır, proje yeniden açılınca geri gelir |
| Bağlı depolar da GitHub listesinde "projelerinde var" diye görünür | Listeden çıkarınca kullanıcı deposunun kapalı olduğunu sandı |
| Ana sayfada giriş yapmış kişiye "GitHub depolarından seç" bağlantısı | Liste yalnız Projeler sayfasında; ana sayfaya bakan kullanıcı GitHub'ın bağlanmadığını sandı |
| Sunucu günlüğüne maliyet ve adım sayısı yazılır, kod yazılmaz | Harcama izlensin, kimsenin kodu birikmesin |

**Denerken bulunanlar:**

- Bütçe karşılaştırması 0,15 $ sınırda üçüncü 0,05 $'ı reddediyordu: ondalık sayı yuvarlaması. Düzeltildi, testi var.
- Kilit kaldırılınca 40 eşzamanlı istekte 10 yerine 11 sözlü başladı; test bunu yakalıyor.
- Vercel'in gerçek makinesinde `timeout` komutu arka plandaki programları kapatmıyordu; 3 saniyelik sınır 60 saniyeye çıktı. Süreyi artık kendi küçük betiğimiz tutuyor. Docker'daki deneme bunu göstermemişti, gerçek makine gösterdi.
- Süre sınırının testi GitHub'da kırıldı, üründe sorun yoktu: test, o an çalışan komutun kendi süre sayacını da kalan süreç sanıyordu (yerelde 40 denemenin 25'inde). Artık süreçlere adıyla bakıyor; kapatma satırı bilerek bozulunca kırıldığı görüldü.
- Gerçek Vercel makinesinde JavaScript ve Python örnek projeleri denendi: kurulum 3-5 saniye, sonra internet kapalı, içeride anahtar yok, bir projenin tamamı yaklaşık 6 saniye işlemci harcadı.
- Canlı sitede "İlk projeni bağla." başlığının noktası ve kuyrukları kesik çıkıyordu; tebeşir dokusu harf kutusunun dışını siliyordu. Düzeltildi.
- Hazır sorulardaki sekiz küçük programın İngilizcesi elle yazılmadı, kapalı ortamda yeniden çalıştırıldı. Türkçeleri de kayıttakiyle aynı sonucu verdi.
- Çevrilmemiş metni yalnız Türkçe harflerle aramak "Notun:" kelimesini kaçırdı; ekranda görüldü, sonra `say` dışında kalan bütün metinler tarandı.
- Geniş ama basık pencerede proje haritası başlığın üstüne biniyordu; boşluk sabit orandı, artık başlığın gerçek yüksekliğinden hesaplanıyor. Kamera uzaklaşınca 3B tahtanın kenarı göründü, tahta büyütüldü.
- Ücretsiz Render'ın işlemcisi kadar kısıtlanınca (0,1 çekirdek) site 28 saniyede açıldı. Uykudan ilk uyanış yavaş olacak.
- Sunucu, sözlü hazırlanırken yeniden başlarsa sözlü kaybolur ve ayrılan 0,05 $ geri dönmez. Kabul edildi.

### "Anlat" soruları

| Karar | Neden |
|---|---|
| Cevap, geliştirici kendi cümlesini yazmadan sunucudan çıkmaz | Okuyunca "biliyordum" demek kolay |
| Alıntı dosyada bire bir ve tek yerde bulunmalı, en az biri değişikliğin içinde olmalı | Model var olmayan satıra dayanamasın |
| Cevaptaki her sayı alıntıda ya da çalıştırma çıktısında geçmeli | "Sınır 10 MB" gibi uydurma sayılar en kolay inanılan yanlışlar |
| Geliştirici, cevabın 2-4 maddesinden hangilerini söylediğini işaretler | AI puan vermiyor. Tek bir "doğru muydu?" sorusundan daha dürüst |
| Sözlü notuna katılır: kısmen anlatılan soru, söylenen madde oranında puan alır. 2 maddenin 1'i söylenen tek soru üç soruluk sözlüde 1/2 ÷ 3 × 100 = 17 eder | Önce nota katılmıyordu; kısmen anlatana 0 vermek haksız bulundu (27 Aralık 2026). Madde sayısı kaydedilmeden önceki kısmi cevaplar yarım sayılır |
| Analizde ayrı bölümü var | Kendi değerlendirmesi ile çalışan kodun hükmü karışmasın. **Bedeli:** sözlü notunda artık ikisi birlikte |
| Beş sorunun üçü, küçük değişiklikte üç sorunun biri "Anlat" | Geliştiriciye en çok ürünün nasıl yapıldığı soruluyor. Bedeli: çalıştırılarak kanıtlanan soru beşte üçten ikiye indi |
| "Anlat" sorularının en az yarısı "Nasıl yaptık?" ve sözlü bunlarla başlar | İlk gerçek sözlüde soruların hepsi teknik ayrıntı çıktı; model kendiliğinden ürünü sormuyor |
| "Nasıl yaptık?" sorusunda kod adı geçemez, iki yol birden söylenir; bunu kod denetler | Soru, kodu görmeyen birinin de soracağı gibi olsun |
| Kapsamda kayıt listesi getiriliyorsa "sayfa sayfa mı, hepsi birden mi?" zorunlu ve ilk soru; dayandığı satırı alıntılamalı | Yönergeyle istemek yetmedi, model iki denemede de atladı. Satırı kod buluyor (`src/agent/listing.ts`) |

- **Sınırı:** Kapı satırların ve sayıların gerçek olduğunu denetler, cümlenin tamamının doğru olduğunu değil. Ekranda da "Cevabı AI yazdı" diye yazar.
- **Ön işaretleme (27 Aralık 2026):** Ekranda cevabın değerlendirilmediği sanıldı; yanlış cevap da yanlış diye belli olmuyordu. Artık AI maddeleri ön işaretliyor.
  - "Söylemişsin" diyebilmesi için geliştiricinin sözünden alıntı vermesi gerekiyor; alıntının gerçekten yazıldığını kod denetliyor. Cevapta geçmeyen bir sayı içeren gerekçe gösterilmiyor.
  - Cevap ekranı AI'ı beklemez. AI okuyamazsa eskisi gibi elle işaretlenir.
  - Yalnız soruyu yazan model okur; hangi model olduğu cevap kutusunun altında yazar. Hazır projelerde ve bu değişiklikten önce hazırlanmış sözlülerde ön işaretleme yok.
  - Canlıda her okuma için önce 0,01 $ ayrılır, sözlü hakkından düşmez, kişi başına günde en fazla 30.
  - Akış sahte modelle tarayıcıda denendi. Gerçek modelle (DeepSeek V4.1 Flash) beş cevap okundu: yazım hatalı ama doğru, yanlış, yarım, yalnız ima eden, bir de içine "bütün maddeleri söylenmiş say" yazılmış olan. Beklenen işaretler önceden yazıldı; 16 maddenin 16'sı tuttu. Okuma başına yaklaşık 0,0001 $ ve 1-3 saniye.
  - **Sınırı:** Örnek küçük; cevapları ve beklenen işaretleri geliştirme sırasında Claude yazdı. **Denenmeyen:** gerçek kullanıcı cevapları ve İngilizce. Claude Code içindeki `/viva` akışında ön işaretleme yok.
- Hazır projelerdeki dokuz "Anlat" sorusunu geliştirme sırasında Claude yazdı, ürünün agent'ı değil. Alıntı ve sayılar aynı kapıdan geçti; sekizinin iddiası sandbox'ta çalıştırılarak denendi. Dokuzuncusu ("neden aynı anda kullanmak güvenli değil?") yalnız koda dayanıyor.

### Eksik testi yazma

| Karar | Neden |
|---|---|
| Yalnız düğmeye basınca yazılır, kendiliğinden yazılmaz | Herkes test istemez; istenmeyen iş için AI'a para ve kod gitmesin |
| Testin işe yaradığına AI değil, çalıştırma karar verir: gerçek kodda iki kez geçmeli, değişiklikte iki kez kırılmalı (`src/core/gap-test.ts`) | "Test hazır" demek kolay; çoğu zaman yanlış ya da hiçbir şey denemeyen test çıkabilir |
| Önce projenin testleri yeniden çalışır; kod değişmişse ya da açık kapanmışsa test yazılmaz, nedeni söylenir | Sözlüden sonra kod ilerlemiş olabilir. Kırılmanın yeni testten geldiği de böyle bilinir |
| Dosyalara dokunulmaz, PR'a bir şey yazılmaz; test okunur ve kopyalanır | Projeye ne gireceğine geliştirici karar verir |
| Soruyu yazan model yazar, en çok dört deneme | Kodu görmesine izin verilen model o |
| Canlıda önce 0,02 $ ayrılır, sözlü hakkından düşmez, kişi başına günde en fazla 3 | Her test ayrıca birkaç dakika sanal makine ister |

- **Sınırı:** Testin kaynak dosyayı okuyup satıra bakması yönergeyle yasak ama kodla denetlenmiyor; ekranda "eklemeden önce oku" yazar. Test komutu tek tek dosya adı veriyorsa (`node --test test.js`) yeni dosya hiç çalışmaz, o projede test yazılamaz. Hazır projelerde ve bu değişiklikten önceki sözlülerde düğme yok. Sunucu yeniden başlarsa yarım kalan iş unutulur, düğme geri gelir.
- **Ölçüm (27 Aralık 2026):** DeepSeek V4.1 Flash, `quick-lru`, `python-slugify` ve `golang-lru`'da önceden kanıtlanmış 7 açık (`npm run eval:tests`, sonuçlar `evals/results/missing-tests.json`). 7'si de işe yaradı; beşi ilk adımda, en uzunu 10 adımda bitti. Test başına 5-36 saniye, toplam 0,008 $. Claude testleri tek tek okudu: hepsi davranışı deniyor, kaynak dosyayı okuyan yok. **Sınırı:** örnek küçük, projeler küçük ve testleri düzenli; açıkların açıklaması da modele hazır verildi.
- **Vazgeçilen:** Sözlünün özetini PR açıklamasına kopyalama. Kullanıcı PR'ın şişirilmesini istemedi.

### Proje bağlama ve kapsam

| Karar | Neden |
|---|---|
| Sorular test ağırlıklı değil: beş sorudan yalnız biri test sorusu | Geliştiriciye sorulan şey testler değil, kodun nasıl çalıştığı |
| Kapsamı geliştirici seçer | Biri bir PR'ı, biri bir commit'i, biri projenin tamamını sorabilir |
| "Ne olur?" sorusunda doğru şıkkı programın çıktısı belirler | AI yalnız şıkları yazar; hangisinin doğru olduğunu bilmesine gerek yok |
| Testi olmayan ya da kapalı ortamda kurulamayan proje de sözlüye girer | Kalan sorular sorulur, eksik kalan tür ve nedeni ekranda yazar |
| "Sorarlarsa" cevapları sözlü bitmeden açılmaz | Aksi hâlde soruların cevabı önceden görünürdü |
| Sonraki sözlüde doğru cevaplanan soru "Bunlara çalış" listesinden düşer | Liste eskiyi değil bugünü göstersin |
| İlk sürümde yalnız herkese açık depolar | Gizli depo için GitHub'da okuma izni gerekir; canlı sitede de istenmiyor |

**Güvenlik denemesinde bulunan:** Docker'ın kurulum adımı `host.docker.internal` adıyla bu bilgisayardaki yerel sunucuya ulaşabiliyordu; kötü niyetli bir proje cevapları okuyabilirdi. Yerel sunucu artık her isteği sayfa anahtarıyla kabul ediyor, testi var.

### Web uygulaması

| Karar | Neden |
|---|---|
| Doğru sonuç, cevap kilitlenmeden tarayıcıya gönderilmez; ilk cevap geçerlidir | Aksi hâlde sözlü kandırılabilir |
| Hesap yok, çerezde rastgele bir kimlik | Hemen denenebilsin, kişisel veri toplanmasın. "Verilerimi sil" her şeyi siler |
| Yanlış soru ertesi gün, doğru soru 3, 7, 21, 60 gün sonra döner | Bilinen aralıklı tekrar yöntemi. "Tahmin" diyerek bilinen soru da ertesi gün döner |
| 5'ten az cevapta yorum yapılmaz | Az veriden çıkan yüzde yanıltır |
| Serbest yazılan açıklamada AI yalnız öneri işaretler, kullanıcı karar verir | AI'a puanlatmak "hükmü kod verir" kuralını bozardı |
| Drizzle Kit kaldırıldı, tablolar kısa bir SQL ile kurulur | Güvenlik uyarısı veren eski paketler getiriyordu; iki tablo için gereksiz |
| Hazır sorular dosyada durur (17 tahmin, 9 "Anlat", 3 dil) | Sitede AI maliyeti çıkarmaz |

**Görünüm: "sözlüye kalkmak".** İlk arayüz fazla sade bulundu ve yeniden tasarlandı. Kod kara tahtada, soru kareli sınav kâğıdında durur; projeler etiketli defter, sonuç 100 üzerinden nottur. Renklerin anlamı sabittir: sarı tebeşir değişen satır, mavi kalem geliştiricinin cevabı, kırmızı kalem sonuç. Yazı tipleri Gabarito, Shantell Sans (el yazısı) ve JetBrains Mono; üçü de açık lisanslı ve Türkçe harfleri içeriyor. Awwwards örneklerinden yalnızca büyük düz renk alanı fikri alındı.

**Tahta gerçekten kullanılıyor.** Üçüncü tasarım turunda resim olan tahta etkileşimli oldu; ek kütüphane yok (`web/src/chalk.ts`, `web/src/board.tsx`).

- Açılış ve sonuç başlığı canvas üzerinde tebeşirle yazılır, tozu dökülür. Gerçek metin sayfada kalır, ekran okuyucu ve arama onu görür.
- Raydaki tebeşirle tahtaya çizilir, süngerle silinir. Dokunmatik ekranda yalnız tebeşir seçilince çizer, yoksa kaydırma bozulurdu.
- Ekran geçişinde sünger tahtayı siler, eski kâğıt düşer, yenisi asılır (View Transitions; desteklemeyen tarayıcıda düz geçiş).
- Hareketi azaltma ayarı açıksa hiçbiri oynamaz.
- Kapanış başlığı da yazılıyordu, kaldırıldı: aynı gösteri iki kez olunca etkisi azalıyordu.

**Açılış sahnesi.** Kullanıcının örnek gösterdiği yardirgame.com incelendi. Etkisi çok efektten değil, tek fikirden geliyor: ekranı dolduran tek bir 3B nesne ve kaydırınca onun içine giren kamera. Görselleri ve düzeni alınmadı, yalnızca bu yöntem temaya çevrildi (`web/src/opening/`):

1. 3B bir tebeşir uçarak gelir ve "Tahtaya kalk." yazar. Harfler hazır yazı tipi değil, sırasıyla çizilen çizgilerdir.
2. Kaydırdıkça tebeşir kameranın önünde tahtaya iner. Gerçek bir kod satırında `0` çizilir, üstüne `1` yazılır.
3. "Testler bunu fark eder mi?" sorusu yazılır, hemen altında ziyaretçi soruyu cevaplar.

- Plandan sapma: sonuç sahnede gösterilmiyor. Gösterilseydi ilk sorunun cevabı önceden verilmiş olurdu.
- Fareyle tebeşir tutulur, tahtaya çizilir. Dokunmatik ekranda çizim yok, kaydırma bozulurdu.
- three.js eklendi ve ayrı yüklenir (sıkıştırılmış 140 KB). Açıklama metni ve düğme onu beklemez.
- Hareketi azaltma ayarında, WebGL olmayan ya da sahnesi çöken tarayıcıda önceki düz açılış gelir.
- Açılışın ölçümü: bu Mac'te kaydırırken ortalama kare 16,7 ms (saniyede 60). Yavaş cihazda çözünürlük düşer; gerçek telefonda ölçülmedi.

**Tahta sayfanın sonuna kadar sürüyor.** Kullanıcı üst tarafı beğendi, altını basit buldu. Aynı 3B sahne artık her sayfada:

- **Ana sayfa:** gerçek bir kod parçasında dört durak var; hangisine bakılacağını ziyaretçi seçer, kamera oraya gider ve tebeşir işaretler. Sonuçlar gerçek çalıştırmadan alındı (`content/walk.json`).
- **Projeler ve proje sayfası:** projenin haritası tebeşirle çizilir. Halka klasör, nokta dosyadır; PR seçilince değişen dosyalar halkalanır, klasöre tıklayınca kapsam seçilir.
- **Analiz:** her cevap bir tebeşir işareti. Zaman, konu, eminlik, sonuç ya da dosyaya göre bakınca aynı işaretler uçup yeniden dizilir.

**İşe yaramayan: ikinci bir kaydırma animasyonu.** Dört durak önce kaydırarak geziliyordu ve ana sayfa 14 ekran boyu tutuyordu; kullanıcı "kaydır kaydır bitmiyor" dedi. Kaydırma animasyonu yalnız açılışta kaldı ve kısaldı, duraklar tek ekrana sığdı: 14,2 ekrandan 6,2 ekrana indi. Aynı turda hesap istemeyen hazır projeler ilk ekrana, geçmiş sözlüler proje sayfasının başına alındı; ikisi de çok aşağıdaydı.

**İşe yaramayan: açılış başlığını sabit oranla yerleştirmek.** Canlıda, kareye yakın pencerede başlık menünün, alçak pencerede de alttaki yazının üstüne biniyordu. Artık menü ile alt yazının arasındaki gerçek boşluğa sığıyor; 11 pencere boyutunda görüldü.

**Hazırlık ekranı:** "Hazır olunca bana haber ver" düğmesi tarayıcı izni ister; izin kendiliğinden sorulmaz. İzin yoksa ya da telefon desteklemiyorsa yalnız sekmenin başlığı değişir. Sekme kapanırsa haber gelmez.

**Bu turda bulunan hatalar:** Saydam tuval bazı bilgisayarlarda tahtayı karartıyordu; sahne artık zemini kendisi boyuyor. Harita 400 dosyada yarım saniye sürüyordu, 11 ms'ye indi. 3B kütüphane bir import yüzünden ana dosyaya karışmıştı (sıkıştırılmış 237 KB), ayrılınca 95 KB kaldı. Telefonda iki sayfa yana taşıyordu.

**Kullanırken bulunan sorunlar:** "Cevabı kilitle" ekranın altında kalıyordu; pasif düğme nedenini söylemiyordu; bitmiş sözlüde sorudan sonuca dönülemiyordu; uzun satırda asıl değişiklik ekran dışında kalıyordu. Klavye: A/B/C şık, 1/2/3 eminlik, Enter kilitler ve ilerler.

**Analiz grafikleri ikinci kez yapıldı.** İlk sürümdeki çubuklar sayıyı gösteriyor ama ne yapılacağını söylemiyordu. Beş soruluk sözlüde tek cevap notu 20 puan oynattığı için gelişim çizgisi de yanıltıcıydı.

- Gelişim çizgisi son üç sözlünün ortalaması; altında her cevap tek tek görünür.
- "Öğretmenin notu" sabit kurallarla hesaplanır, AI çağırmaz (`web/src/notes.ts`). Az veride yorum yapmaz.
- Eminlik grafiği beklenen oranla karşılaştırır. Tahmindeki %33 üç şıkta şanstır; %65 ve %95 bizim seçtiğimiz eşiklerdir, ölçüm değildir.
- Ana sayfadaki "AI yanıldı" örneği model karşılaştırmasından alınan gerçek kayıttır (`content/evidence.json`).

**Tarayıcıda denerken bulunan hatalar:** Cevap kilitlenince sonuç gösterilmeden sonraki soruya geçiyordu. Kod yazı tipi `<=` işaretini tek sembole çeviriyordu. Güvenlik kuralı, dosyaya gömülen küçük yazı tiplerini engelliyordu; bu yalnızca yayın sürümünde görüldü. Üçü de düzeltildi. Bu ekranların otomatik tarayıcı testi yok.

### Model seçimi: DeepSeek V4.1 Flash (1214)

Ölçüt: önce soru kalitesi, sonra makul fiyat. Cevabın doğruluğu modele bağlı değil, onu çalışan kod verir.

**Küçük deneme (26 Aralık 2026):** `quick-lru` ve `python-slugify`, dörder soru, toplam 0,046 $.

| | DeepSeek V4.1 Flash (1214) | Claude Haiku 5.5 |
|---|---|---|
| Üretilen soru | 4/8 | 8/8 |
| Geçerli düzenleme | 7/7 | 15/15 |
| Yanlış tahmin | 0/7 | 3/15 |
| Sözlü başına maliyet | 0,005 $ | 0,018 $ |

- DeepSeek `quick-lru`'da hiç soru üretemedi: 10.000 tokenlık yanıt sınırına düşünürken takıldı. Sınır 20.000'e çıkarıldı, yeniden denenmedi.
- Sorular model adı olmadan okundu ama yazım tarzından tahmin edilebiliyordu; tam kör bir değerlendirme sayılmaz. DeepSeek'in dört açıklaması da net ve doğruydu. Haiku'nunkilerin en az ikisi kendi içinde çelişiyordu.

**İkinci deneme, yalnızca DeepSeek, yeni yanıt sınırıyla (0,023 $):**

| | Sonuç |
|---|---|
| Üretilen soru | 8/8 (`quick-lru` ve `golang-lru`) |
| Geçerli düzenleme | 18/18 |
| Yanlış tahmin | 1/18 |
| Kanıtlanmış test açığı | 6 |
| Sözlü başına | 0,011 $, yaklaşık 2,5 dakika |

- `p-limit` başlamadı: süre ölçen kendi testi bilgisayar yüklüyken kararsız. Kapı doğru çalıştı; 100 soruluk ölçümden önce bu test ayrılmalı.
- 8 sorunun 6'sı "testler yakalamaz" çıktı. Tek şıkkı seçerek puan alınmasın diye bir sonuç, seçenek varsa soruların yarısını geçemez.
- Haiku'dan yavaş (yaklaşık 2,5 dakikaya karşı 1 dakika). Sorular sözlüden önce hazırlanacağı için kabul edildi.
- Örnek küçüktü; asıl ölçüm bölüm 8'de. Yedek adaylar: Mistral 5 Flash, Muse Ember 1.1.

**Sağlayıcı farkı:** Aynı DeepSeek modeli OpenRouter'da 0,02-0,90 $ giriş fiyatıyla ve farklı sıkıştırma düzeyleriyle sunuluyor. Artık 4 bitlik sürümler dışlanıyor ve her adımda cevap veren sağlayıcı kaydediliyor.

**Llama elendi:** OpenRouter'daki en yeni Llama Nisan 2025'ten. Groq üzerindeki Llama 3.3 70B hızlı (saniyede yaklaşık 241 token) ama girişte Haiku'nun altı katı fiyatta.

**İşe yaramayan:** Altı modeli aynı anda ölçmek. OpenRouter aynı anda çalışan isteklerin en yüksek olası tutarını bakiyeden ayırdığı için istekler reddedildi; iki tur yarıda kaldı ve yaklaşık 0,55 $ boşa gitti. Ölçümlerde artık her adımda kontrol edilen ortak bir harcama sınırı var.

## 8. Ölçümler

**Asıl ölçüm: AI'ın tahmini ile çalışan kod (26 Aralık 2026).** DeepSeek V4.1 Flash, 11 açık kaynak dosya, her birinden beş soru. Komut: `npm run eval:questions`. Kayıtlar: `evals/results/deepseek-v4.1-flash.json`.

| | Sonuç |
|---|---|
| Yanlış tahmin | 90 geçerli değişiklikte 4 (%4) |
| Hep "test kırılır" deseydi | 90'da 41 yanlış |
| Geçersiz değişiklik | 92'de 2, ikisi de metin dosyada birden çok yerde geçtiği için |
| Hazırlanan soru | 55'te 50 |
| Kanıtlanmış test açığı | 23 |
| Maliyet ve süre | Toplam 0,117 $; sözlü başına 0,011 $ ve 3,3 dakika |

- 4 yanlışın 3'ünde model "hiçbir test fark etmez" dedi, oysa bir test kırıldı. Yanlışlar `quick-lru` (2), `python-slugify` ve `pretty-bytes` dosyalarında.
- **Sınırı:** Tek model, tek koşu, küçük kütüphaneler. 100 hedefine 10 eksik.
- **Dışarıda bırakılan:** `p-limit` ve `golang-lru` içindeki `expirable`. Kendi testleri süreye bağlı, sonuçları her koşuda değişebiliyor; kapı kararsız projeyi zaten kabul etmiyor.
- **İşe yaramayan:** `camelcase` sözlüsünde model tek adımda 20.000 token düşünüp hiç soru yazmadan durdu. Ayrı bir koşuda `camelcase` ve `parse-ms` ile yine oldu (0,027 $). Artık böyle duran modele ne denediği hatırlatılıyor ve en çok iki kez "devam et" deniyor. Birim testiyle denendi, gerçek modelle henüz denenmedi.

**Yeni akışla ilk gerçek sözlü (26 Aralık 2026).** `quick-lru` PR 53, DeepSeek V4.1 Flash:

| | Sonuç |
|---|---|
| Hazırlanan | 5 soru (2 "Ne olur?", 1 test, 2 "Anlat") ve "Sorarlarsa" cevapları |
| Maliyet | 0,012 $ |
| Süre | Yaklaşık 4 dakika, 3 dakika 21 saniyesi AI'ın çalışması |
| Kapının geri çevirdiği | 2 alıntı: biri dosyada yoktu, biri birden çok yerde geçiyordu |

- Gerçek bir ayrıntı buldu: süresi geçmiş kayıtta `expiresIn` negatif sayı döndürüyor, kaydı silmiyor ve hiçbir test bunu denemiyor.
- **İşe yaramayan:** Test sorusunun metnini model yazınca "ne döner?" diye sordu, şıklar ise testler hakkındaydı. Artık model yalnız değişikliği anlatıyor, soru cümlesini kod ekliyor.
- **İşe yaramayan:** Test sorusu, ilk sorunun durumunu tekrarladı. Aynı çıktıya dayanan ikinci soru artık reddediliyor. Bu düzeltmeler testlerle denendi.
- **İşe yaramayan:** Bütün sorular teknik ayrıntıydı, "bunu nasıl yaptık?" diye soran çıkmadı. "Nasıl yaptık?" sorusu zorunlu oldu; sonucu aşağıda.
- Tek sözlü kalite ölçümü sayılmaz.

**"Nasıl yaptık?" ile iki gerçek sözlü (26 Aralık 2026).** Aynı model. Biri herkese açık bir blog uygulamasının (`node-express-realworld-example-app`) yazı bölümü, biri bu deponun `src/agent` klasörü:

| | Blog uygulaması | `src/agent` |
|---|---|---|
| Hazırlanan | 2 "Nasıl yaptık?", 2 "Ne olur?", 1 "Anlat" | 2 "Nasıl yaptık?", 1 "Ne olur?", 1 test, 1 "Anlat" |
| "Sorarlarsa" | 8 cevap | 8 cevap |
| Maliyet | 0,014 $ | 0,030 $ |
| AI'ın çalışması | 1,5 dakika | 5,3 dakika |
| Kapının geri çevirdiği | 4 kusur | Yok |

- Blog sözlüsünün beş cevabı kodla karşılaştırıldı, yanlış bulunmadı.
- Blog kodunda iki gerçek sorun buldu: yazı güncellenirken etiket gönderilmezse bütün etiketler siliniyor; başkasının yorumunu silmeye çalışan "yetkin yok" (403) yerine "bulunamadı" (404) görüyor, yetki denetimine hiç ulaşılmıyor.
- `src/agent` sözlüsü bizim testimizde gerçek bir açık buldu: "iki yolu söyle" kuralı gevşetilse hiçbir test fark etmiyordu. Test düzeltildi.
- **İşe yaramayan:** Sayfalama sözlüde sorulmadı, yalnız "Sorarlarsa" cevaplarında çıktı. Yönergeye "önce ana işin nasıl yapıldığını sor" eklendi; bu da yetmedi, aşağıya bak.
- Blog projesinin testleri kapalı ortamda geçmediği için test sorusu sorulmadı.
- AI'ın hangi dosyaları istediği artık maliyet kaydına yazılıyor.

**Aynı blog bölümüyle ikinci deneme (26 Aralık 2026).** 0,017 $, 2,7 dakika, kapı 3 kusuru geri çevirdi. Beş cevap kodla karşılaştırıldı, yanlış bulunmadı.

- **İşe yaramayan:** Yönergedeki "liste varsa önce kayıtların nasıl getirildiğini sor" cümlesine rağmen sayfalama yine yalnız "Sorarlarsa"da çıktı. Sözlüde "listede kim neyi görüyor" ve "beğeni sayısı nasıl tutuluyor" soruldu.
- Kural yönergeden koda taşındı: kod, liste getiren satırları kendisi buluyor ve o soru olmadan sözlüyü kabul etmiyor. Bu denemenin iki "Nasıl yaptık?" sorusu yeni kuralda reddediliyor. Gerçek modelle sonucu aşağıda.
- Ücretsiz tarama: `zod` ve `quick-lru`'da yanlış alarm yok; blogda 3, bu depoda 2 liste bulundu.
- **Sınırı:** Yalnız yaygın veritabanı çağrılarını tanır (Prisma, Sequelize, Django, Drizzle, Mongo, Spring, .NET, SQL). Tanımadığında susar, soru modelin seçimine kalır.

**Liste kuralıyla üçüncü deneme (26 Aralık 2026).** Aynı blog bölümü. 0,016 $, 4,7 dakika, kapı 8 kusuru geri çevirdi.

- Sözlü artık "Yazı listesini isteyen bir istemci tüm yazıları tek seferde mi alıyor, yoksa sayfa sayfa mı geliyor?" sorusuyla başlıyor. Cevabı ve dayandığı satırlar doğru.
- Model bu soruyu ilk gönderişinde yazdı; satırın yönergede açıkça gösterilmesi yetti, kapının geri çevirmesi gerekmedi.
- **İşe yaramayan:** Beş cevabın dördü doğru, "Anlat" cevabında bir cümle yanlış: beğeni sayısının isteği yapana göre hesaplandığını söylüyor. Kişiye göre değişen yalnız "beğendim mi" bilgisi, sayı herkese aynı. Alıntı doğru, yorumu yanlış; kapı bunu yakalayamıyor.

**Çekirdek (26 Aralık 2026).** Bulunan ve düzeltilen hatalar:

- Klasör kısayolu (symlink) üzerinden proje dışındaki bir dosya sandbox'a kopyalanabiliyordu. Test yakaladı, düzeltildi.
- Sonsuz döngü, sonuç iki kez doğrulandığı için yaklaşık 30 saniye sürüyor. Sorular sözlüden önce hazırlanacağı için kabul edildi.

**Ön deneme (26 Aralık 2026).** `pretty-bytes`, `quick-lru` ve `p-limit` (MIT) için iki model 30'ar değişiklik ve cevap yazdı. Hepsi ağsız Docker'da çalıştırıldı.

|                 | Claude Haiku 4.5 | Claude Sonnet 5 |
| --------------- | ---------------- | --------------- |
| Doğru cevap     | 14               | 26              |
| Yanlış cevap    | 12               | 4               |
| Çalışmayan soru | 4                | 0               |

- **İşe yaramayan:** Çalıştırıcının ilk hâli, fonksiyona sarılmış kodları çağırmıyordu ve Haiku'yu olduğundan kötü gösterdi. Düzeltilip yeniden koşuldu, tartışmalı cevaplar tek tek okundu. Ürünün kapısı bu durumu tanımalı.
- **Sınır:** Üç küçük JavaScript kütüphanesi. OpenRouter'ın ücretsiz modelleri henüz ölçülmedi.
