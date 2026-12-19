# Supabase: σκανάρισμα αποδείξεων

1. Τρέξε το `sql/004_expenses.sql` (πίνακες `expenses`, `expense_items`).
2. Ανέβασε τη function: `supabase functions deploy scan-receipt --project-ref wgwqztzmnqglikyowmfa`
3. Βάλε το κλειδί: `supabase secrets set ANTHROPIC_API_KEY=... --project-ref wgwqztzmnqglikyowmfa`

Χωρίς το βήμα 2 ή 3 η εφαρμογή δουλεύει κανονικά: οι αποδείξεις μένουν «προς ανάγνωση» και το κουμπί «✨ Ανάγνωση με Claude» τις στέλνει στο Claude.
