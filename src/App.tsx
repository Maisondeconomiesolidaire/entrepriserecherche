import React, { useState, useEffect } from 'react';
import { Search, MapPin, Building2, Briefcase, AlertCircle, ChevronLeft, ChevronRight, Loader2, Info, Navigation, User, Download } from 'lucide-react';
 
export default function App() {
  // Contexte mis à jour : on peut désormais mettre une ville complète ou une adresse
  const [location, setLocation] = useState('60650 Lachapelle-aux-Pots');
  const [radius, setRadius] = useState('10'); // Rayon en km par défaut
  const [nafCode, setNafCode] = useState('94.99z'); // asso
  const [nomPersonne, setNomPersonne] = useState('');
  const [prenomsPersonne, setPrenomsPersonne] = useState('');
 
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
 
  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalResults, setTotalResults] = useState(0);
 
  // Nouveaux états pour gérer l'export Excel
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(null);
  const [lastSearchParams, setLastSearchParams] = useState(null);
  const [lastEndpoint, setLastEndpoint] = useState('');

  // États pour l'authentification
  const [password, setPassword] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authError, setAuthError] = useState('');
 
  const searchCompanies = async (currentPage = 1) => {
    if (!location && !nafCode && !nomPersonne && !prenomsPersonne) {
      setError('Veuillez renseigner au moins un critère de recherche.');
      return;
    }
 
    setLoading(true);
    setError('');
   
    try {
      let endpoint = 'https://recherche-entreprises.api.gouv.fr/search';
      const params = new URLSearchParams({
        page: currentPage.toString(),
        per_page: '10',
        etat_administratif: 'A' // Filtre strict : uniquement les entreprises actives
      });
 
      if (nafCode) params.append('activite_principale', nafCode);
      if (nomPersonne) params.append('nom_personne', nomPersonne.trim());
      if (prenomsPersonne) params.append('prenoms_personne', prenomsPersonne.trim());
 
      // Traitement intelligent de la localisation via l'API Adresse
      if (location) {
        let lat, long, cityCode, postCode;
 
        if (/^\d{5}$/.test(location.trim())) {
          postCode = location.trim();
          if (radius && radius !== '0') {
            const geo = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${postCode}&limit=1`);
            const geoData = await geo.json();
            if (geoData.features?.length > 0) {
              [long, lat] = geoData.features[0].geometry.coordinates;
            }
          }
        } else {
          const geo = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(location)}&limit=1`);
          const geoData = await geo.json();
         
          if (geoData.features?.length > 0) {
            const feature = geoData.features[0];
            [long, lat] = feature.geometry.coordinates;
            cityCode = feature.properties.citycode; // Code INSEE (plus précis pour l'API entreprise)
            postCode = feature.properties.postcode;
          } else {
            throw new Error("Impossible de localiser cette adresse avec précision. Essayez de la modifier.");
          }
        }
 
        // Choix de l'endpoint et des paramètres
        if (radius && radius !== '0' && lat && long) {
          endpoint = 'https://recherche-entreprises.api.gouv.fr/near_point';
          params.append('lat', lat);
          params.append('long', long);
          params.append('radius', radius);
        } else {
          // Recherche exacte (sans rayon)
          if (cityCode) {
            params.append('code_commune', cityCode);
          } else if (postCode) {
            params.append('code_postal', postCode);
          } else {
            params.append('q', location); // Fallback ultime
          }
        }
      }
 
      // Sauvegarde des paramètres pour l'export Excel ultérieur
      setLastEndpoint(endpoint);
      setLastSearchParams(new URLSearchParams(params.toString()));
 
      // Appel à l'API Entreprises
      const response = await fetch(`${endpoint}?${params.toString()}`, {
        method: 'GET',
        headers: {
          'accept': 'application/json'
        }
      });
 
      const data = await response.json();
 
      if (!response.ok) {
        throw new Error(data.erreur || 'Une erreur est survenue lors de la recherche.');
      }
 
      setResults(data.results || []);
      setTotalPages(data.total_pages || 0);
      setTotalResults(data.total_results || 0);
      setPage(data.page || 1);
 
    } catch (err) {
      setError(err.message);
      setResults([]);
      setTotalPages(0);
      setTotalResults(0);
    } finally {
      setLoading(false);
    }
  };
 
  const handleExport = async () => {
    if (!lastSearchParams || !lastEndpoint) return;
    setIsExporting(true);
    setExportProgress(0);
   
    try {
      let allResults = [];
      let currentExpPage = 1;
      let keepFetching = true;
      const MAX_PAGES = 400; // Sécurité : Limite classique d'API pour 10 000 résultats max (400 * 25)
     
      // On boucle pour récupérer l'ENSEMBLE des résultats correspondants
      while (keepFetching && currentExpPage <= MAX_PAGES) {
        const expParams = new URLSearchParams(lastSearchParams.toString());
        expParams.set('per_page', '25'); // Maximum autorisé par l'API
        expParams.set('page', currentExpPage.toString());
       
        const response = await fetch(`${lastEndpoint}?${expParams.toString()}`, {
          headers: { 'accept': 'application/json' }
        });
        const data = await response.json();
       
        if (data.results && data.results.length > 0) {
          allResults = [...allResults, ...data.results];
        }
       
        // Mise à jour de la progression pour l'UI
        const totalPagesForExport = Math.min(data.total_pages || 1, MAX_PAGES);
        setExportProgress(Math.round((currentExpPage / totalPagesForExport) * 100));
 
        if (currentExpPage >= (data.total_pages || 1)) {
          keepFetching = false;
        }
        currentExpPage++;
      }
 
      // Formatage structuré des données pour Excel
      const dataToExport = allResults.map(c => {
        // Concaténer tous les dirigeants ET élus pour l'export Excel
        const partiesPrenantes = [...(c.dirigeants || []), ...(c.elus || [])];
        const dirigeantsStr = partiesPrenantes.length > 0
          ? partiesPrenantes.map(d => `${d.prenoms || ''} ${d.nom || ''} ${d.qualite ? `(${d.qualite})` : ''}`.trim()).join(' ; ')
          : 'Non renseigné';
 
        return {
          'SIREN': c.siren,
          'Nom de l\'entreprise': c.nom_complet || 'Non communiqué',
          'État': 'En activité',
          'Dirigeant(s) / Élu(s)': dirigeantsStr,
          'Activité Principale': `${c.activite_principale} - ${c.libelle_activite_principale}`,
          'Adresse Locale': c.matching_etablissements?.[0]?.adresse || 'Non renseignée',
          'Adresse Siège': c.siege?.adresse || 'Non renseignée',
          'Date Création': c.date_creation ? new Date(c.date_creation).toLocaleDateString('fr-FR') : 'N/A'
        };
      });
 
      // Import dynamique de SheetJS pour générer un vrai fichier .xlsx sans dépendance locale
      // @ts-ignore
      const XLSX = await import('https://cdn.sheetjs.com/xlsx-latest/package/xlsx.mjs');
      const worksheet = XLSX.utils.json_to_sheet(dataToExport);
      const workbook = XLSX.utils.book_new();
     
      // Ajustement de la largeur des colonnes
      worksheet['!cols'] = [
        { wch: 12 }, { wch: 35 }, { wch: 12 }, { wch: 25 },
        { wch: 45 }, { wch: 40 }, { wch: 40 }, { wch: 15 }
      ];
 
      XLSX.utils.book_append_sheet(workbook, worksheet, "Entreprises Actives");
      XLSX.writeFile(workbook, "Export_Entreprises_Actives.xlsx");
 
    } catch (err) {
      console.error("Erreur lors de l'export", err);
      setError("Une erreur est survenue lors de la génération du fichier Excel.");
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };
 
  const handleSubmit = (e) => {
    e.preventDefault();
    searchCompanies(1);
  };
 
  const handlePageChange = (newPage) => {
    if (newPage > 0 && newPage <= totalPages) {
      searchCompanies(newPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
 
  useEffect(() => {
    searchCompanies(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = () => {
    if (password === 'Prairie60650') {
      setIsAuthenticated(true);
    } else {
      setAuthError('Mot de passe incorrect');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="bg-white p-8 rounded-2xl shadow-lg max-w-md w-full">
          <h2 className="text-2xl font-bold text-center mb-6">Accès protégé</h2>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Entrez le mot de passe"
            className="w-full p-3 border border-slate-300 rounded-lg mb-4"
          />
          <button
            onClick={handleLogin}
            className="w-full bg-blue-600 text-white p-3 rounded-lg hover:bg-blue-700"
          >
            Se connecter
          </button>
          {authError && <p className="text-red-500 mt-4">{authError}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
       
        {/* Header */}
        <header className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8 text-center md:text-left">
          <div className="flex flex-col md:flex-row items-center gap-4">
            <div className="h-16 w-16 bg-blue-600 rounded-xl flex items-center justify-center text-white shrink-0 shadow-inner">
              <Building2 size={32} />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
                Recherche d'Entreprises
              </h1>
              <p className="text-slate-500 mt-1">
                Trouvez des établissements par activité (NAF/APE) autour de vos chantiers.
              </p>
            </div>
          </div>
        </header>
 
        {/* Search Form */}
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
           
            {/* Input Localisation */}
            <div className="space-y-2 md:col-span-8">
              <label htmlFor="location" className="text-sm font-semibold text-slate-700 block">
                Adresse, Ville ou Code Postal
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  id="location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ex: 60650 Lachapelle-aux-Pots"
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                />
              </div>
            </div>
 
            {/* Select Rayon */}
            <div className="space-y-2 md:col-span-4">
              <label htmlFor="radius" className="text-sm font-semibold text-slate-700 block">
                Périmètre géographique
              </label>
              <div className="relative">
                <Navigation className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <select
                  id="radius"
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="0">Recherche exacte</option>
                  <option value="1">Rayon de 1 km</option>
                  <option value="5">Rayon de 5 km</option>
                  <option value="10">Rayon de 10 km</option>
                  <option value="20">Rayon de 20 km</option>
                  <option value="50">Rayon de 50 km</option>
                </select>
              </div>
            </div>
 
            {/* Input NAF */}
            <div className="space-y-2 md:col-span-8">
              <label htmlFor="nafCode" className="text-sm font-semibold text-slate-700 block">
                Code NAF / APE ou Mots-clés d'activité
              </label>
              <div className="relative">
                <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  id="nafCode"
                  type="text"
                  value={nafCode}
                  onChange={(e) => setNafCode(e.target.value)}
                  placeholder="Ex: 71.12B"
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                />
              </div>
            </div>
 
            {/* Nouveaux champs Dirigeant */}
            <div className="space-y-2 md:col-span-6">
              <label htmlFor="nomPersonne" className="text-sm font-semibold text-slate-700 block">
                Nom du dirigeant / élu
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  id="nomPersonne"
                  type="text"
                  value={nomPersonne}
                  onChange={(e) => setNomPersonne(e.target.value)}
                  placeholder="Ex: Dupont"
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                />
              </div>
            </div>
 
            <div className="space-y-2 md:col-span-6">
              <label htmlFor="prenomsPersonne" className="text-sm font-semibold text-slate-700 block">
                Prénom(s)
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  id="prenomsPersonne"
                  type="text"
                  value={prenomsPersonne}
                  onChange={(e) => setPrenomsPersonne(e.target.value)}
                  placeholder="Ex: Jean"
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                />
              </div>
            </div>
           
            {/* Submit Button */}
            <div className="md:col-span-12 flex items-end justify-end mt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full md:w-auto px-8 py-3 h-[46px] bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : <Search size={20} />}
                <span>Rechercher</span>
              </button>
            </div>
 
          </div>
        </form>
 
        {/* Error State */}
        {error && (
          <div className="bg-red-50 text-red-700 border border-red-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="shrink-0 mt-0.5" size={20} />
            <p className="text-sm font-medium">{error}</p>
          </div>
        )}
 
        {/* Results Info and Export */}
        {!loading && !error && results.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-2">
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Info size={16} />
              <span>
                {totalResults.toLocaleString('fr-FR')} résultat(s) actif(s) trouvé(s)
                {radius !== '0' && location ? ` dans un rayon de ${radius}km` : ''}
              </span>
            </div>
           
            <button
              onClick={handleExport}
              disabled={isExporting}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-70 shadow-sm min-w-[170px]"
            >
              {isExporting ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />}
              <span>{isExporting && exportProgress !== null ? `Extraction... ${exportProgress}%` : 'Exporter (XLSX)'}</span>
            </button>
          </div>
        )}
 
        {/* Results List */}
        <div className="space-y-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse flex flex-col gap-4">
                <div className="h-6 bg-slate-200 rounded w-1/3"></div>
                <div className="h-4 bg-slate-200 rounded w-1/4"></div>
                <div className="h-4 bg-slate-200 rounded w-1/2 mt-2"></div>
              </div>
            ))
          ) : results.length > 0 ? (
            results.map((company) => {
              // Fusionner dirigeants (entreprises) et élus (associations)
              const partiesPrenantes = [...(company.dirigeants || []), ...(company.elus || [])];
             
              return (
              <div key={company.siren} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition-shadow">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {company.nom_complet || 'Nom non communiqué'}
                    </h3>
                    <div className="flex items-center gap-2 text-sm text-slate-500 mt-1">
                      <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-xs">
                        SIREN: {company.siren}
                      </span>
                      {company.date_creation && (
                        <span>• Création: {new Date(company.date_creation).toLocaleDateString('fr-FR')}</span>
                      )}
                    </div>
                  </div>
                 
                  {/* Ne montre plus que le badge Actif puisqu'on filtre côté API */}
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 shrink-0 w-fit">
                    En activité
                  </span>
                </div>
 
                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Ligne Dirigeant / Élu */}
                  <div className="flex items-start gap-3 md:col-span-2">
                    <User className="text-slate-400 mt-0.5 shrink-0" size={18} />
                    <span className="text-sm text-slate-600 leading-snug">
                      <span className="font-semibold text-slate-700">Dirigeant(s) / Élu(s) : </span>
                      {partiesPrenantes.length > 0 ? (
                        <span className="text-slate-900">
                          {partiesPrenantes.map((d, idx) => (
                            <span key={idx} className="inline-block mr-2">
                              {d.prenoms} <span className="uppercase">{d.nom}</span> {d.qualite ? <span className="text-slate-500 italic">({d.qualite})</span> : ''}
                              {idx < partiesPrenantes.length - 1 ? ',' : ''}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="italic text-slate-400">Non renseigné</span>
                      )}
                    </span>
                  </div>
 
                  {/* Lignes Adresse et Activité */}
                  <div className="flex items-start gap-3">
                    <MapPin className="text-slate-400 mt-0.5 shrink-0" size={18} />
                    <span className="text-sm text-slate-600 leading-snug">
                      {/* Affiche l'adresse locale si trouvée via la recherche géo, sinon le siège */}
                      {company.matching_etablissements?.[0]?.adresse || company.siege?.adresse || 'Adresse non communiquée'}
                      {company.matching_etablissements?.length > 0 && company.matching_etablissements[0].adresse !== company.siege?.adresse && (
                        <span className="block text-xs text-blue-600 mt-1 font-medium">Établissement localisé (Siège ailleurs)</span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-start gap-3">
                    <Briefcase className="text-slate-400 mt-0.5 shrink-0" size={18} />
                    <span className="text-sm text-slate-600 leading-snug">
                      {company.matching_etablissements?.[0]?.activite_principale || company.activite_principale} - {company.matching_etablissements?.[0]?.libelle_activite_principale || company.libelle_activite_principale || 'Activité non précisée'}
                    </span>
                  </div>
                </div>
              </div>
            )})
          ) : !error && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center flex flex-col items-center justify-center">
              <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center text-slate-400 mb-4">
                <Search size={28} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Aucun résultat</h3>
              <p className="text-slate-500 mt-1 max-w-md">
                Nous n'avons trouvé aucune entreprise. Essayez d'élargir le rayon de recherche ou de modifier le code NAF.
              </p>
            </div>
          )}
        </div>
 
        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <button
              onClick={() => handlePageChange(page - 1)}
              disabled={page === 1}
              className="flex items-center gap-1 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={16} />
              Précédent
            </button>
            <span className="text-sm font-medium text-slate-500">
              Page {page} sur {Math.min(totalPages, 1000)}
            </span>
            <button
              onClick={() => handlePageChange(page + 1)}
              disabled={page === Math.min(totalPages, 1000)}
              className="flex items-center gap-1 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Suivant
              <ChevronRight size={16} />
            </button>
          </div>
        )}
       
      </div>
    </div>
  );
}
