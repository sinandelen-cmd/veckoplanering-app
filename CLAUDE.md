# Arbetsrutin för veckoplanering-appen

Projektet är en React + Vite + Supabase-app för årsplanering. Svenska i användargränssnitt och i kommunikation med användaren.

## Varje ändring
1. Gör ändringen och kontrollera den lokalt med `npm run test:all`.
2. Om något fel uppstår: åtgärda, kör om, upprepa tills allt är grönt eller ett verkligt hinder finns.
3. Ta skärmbilder av det ändrade när det gäller utseende (desktop 1366 px, och vid behov surfplatta och mobil), och jämför före/efter.
4. Avsluta inte arbetet förrän `npm run test:all` är grönt, eller tydligt redovisat vad som inte gick att köra.
5. Committa och pusha till feature-branchen. Inget mergas till `main` och inget publiceras utan tydligt ja från användaren.

## Testmiljö och testdata
- Testerna använder fiktiv data via `tests/ui/fake-supabase.js`. Byggkonfigurationen byter ut `src/supabase.js` mot den fiktiva klienten.
- Test får aldrig peka mot produktionsdatabasen (`siirwdmgbxwycndrxduu`). `test:real*`-skripten gör det och körs inte automatiskt.
- Använd aldrig riktiga planeringar, elevuppgifter, konton eller användardata i tester.
- Skriv inga automatiska skrivtester mot produktion.

## Skydd som inte får brytas
- Radera aldrig befintliga planeringar eller användardata.
- Skriv inte över sparade uppgifter.
- Ändra inte produktionsdatabasen utan godkännande.
- Ändra inte design eller funktion utanför uppdraget utan godkännande.
- Publicera inte till Cloudflare utan tydligt ja. "Ok" räknas inte.
- Merga inte PR #34 utan godkännande.
- Behåll publiceringsspärrarna i `.github/workflows/deploy-cloudflare.yml` (main, repo-variabeln, bekräftelsetexten PUBLICERA).

## Kommandon
- `npm run test:all`: lint, statisk kontroll, bygg, alla kontroller och UI-tester i följd. Sammanfattning i slutet.
- `npm run test:ui:<namn>`: ett enskilt UI-test, till exempel `test:ui:layout`.
- `CHROMIUM_PATH=/opt/pw-browsers/chromium` används i sandboxen. Utan variabeln används Playwrights egen Chromium.
- Kör inte `playwright install` i sandboxen.

## Kända avvikelser
- `test:ui:subject-archive` var redan rött på `main` innan den här rutinen infördes. Den ingår inte i `test:all`.

## Rapport efter avslutat arbete
Redovisa kort, och bara sådant som faktiskt körts:
- Genomförda ändringar
- Godkända funktionstester
- Godkända visuella tester
- Kontrollerade befintliga funktioner
- Upptäckta och åtgärdade fel
- Kvarstående problem
- Tester som inte kunde köras, med orsak
