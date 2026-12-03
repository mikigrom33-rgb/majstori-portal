# Majstori.rs.ba

Katalog majstora, izvođača i firmi (TanStack Start + React + Supabase).

## Šta treba
- Hosting s **Node.js 22+** (VPS ili Node hosting). Obični PHP/cPanel hosting bez Node.js-a nije dovoljan.
- Vlastiti **Supabase** projekat (baza, prijava, slike).
- Domen s HTTPS-om.

## 1. Baza
1. Napravite projekat na supabase.com.
2. SQL Editor → zalijepite cijeli `database/setup.sql` → Run (samo jednom, na praznom projektu).
   Zatim isto uradite s `database/update-001-pozicije.sql` (pozicije po uslugama; samo jednom).
3. Authentication → isključite javnu registraciju (Allow new users to sign up).
4. Authentication → Users → Add user: vaš e-mail i duga, jedinstvena lozinka (potvrdite e-mail).
5. SQL Editor, sa svojim e-mailom:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'vas@email.com';
```

## 2. Podešavanje i pokretanje
```sh
cp .env.example .env     # upišite svoje ključeve
npm install
npm test
npm run build
npm start                # http://127.0.0.1:3000
```
Lokalni razvoj: `npm run dev`.
Vrijednosti `VITE_*` ugrađuju se pri buildu: nakon njihove izmjene ponovo pokrenite `npm run build`.
Prvi uspješan `npm install` pravi `package-lock.json`; sačuvajte ga.

## 3. Server (VPS)
Aplikaciju držite stalno pokrenutom (npr. `pm2 start npm --name majstori -- start`),
a ispred nje postavite nginx s HTTPS certifikatom (npr. certbot):

```nginx
server {
    server_name www.vasdomen.ba;
    client_max_body_size 12m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;   # obavezno: zaključavanje prijave
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Port 3000 ne smije biti dostupan izvana.

## Domen
U kodu je upisan `www.majstori.rs.ba` (`src/routes/sitemap[.]xml.ts`, `src/routes/usluge/$slug.tsx`,
te tekstovi na stranicama). Ako uzmete drugi domen, promijenite ga.
