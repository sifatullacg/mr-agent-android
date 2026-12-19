import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Droplets,
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
  Wind,
} from 'lucide-react';
import { formatRelativeTime } from '../data/defaults';
import { AreaCoords } from '../types/dispatch';

interface WeatherAlert {
  id: string;
  severity: 'high' | 'moderate' | 'info';
  source: 'official' | 'advisory';
  title: string;
  description: string;
}

interface WeatherPayload {
  updatedAt: string;
  timezone: string;
  current: {
    tempC: number;
    feelsLikeC: number;
    humidityPct: number;
    windKmh: number;
    gustsKmh: number;
    precipitationMm: number;
    condition: string;
    weatherCode: number;
    peakPrecipPct: number;
  };
  alerts: WeatherAlert[];
}

interface NewsArticle {
  title: string;
  source: string;
  link: string;
  pubDate: string;
}

interface LocalIntelPanelProps {
  coords: AreaCoords | null;
}

export function LocalIntelPanel({ coords }: LocalIntelPanelProps) {
  const [unit, setUnit] = useState<'C' | 'F'>(() =>
    localStorage.getItem('mr_agent_temp_unit') === 'F' ? 'F' : 'C'
  );
  const [weather, setWeather] = useState<WeatherPayload | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [newsQuery, setNewsQuery] = useState<string>('');
  const [activeNewsQuery, setActiveNewsQuery] = useState<string>('');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('mr_agent_temp_unit', unit);
  }, [unit]);

  const formatTemp = (c: number) =>
    unit === 'F' ? `${Math.round((c * 9) / 5 + 32)}°F` : `${c.toFixed(1)}°C`;

  const fetchWeather = useCallback(async (lat: number, lon: number) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(
        `/api/local/weather?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
      );
      if (!res.ok) throw new Error('Weather unavailable');
      const data = (await res.json()) as WeatherPayload;
      setWeather(data);
    } catch {
      setWeatherError('Could not load live weather for these coordinates.');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const fetchNews = useCallback(async (query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setNewsLoading(true);
    setNewsError(null);
    setActiveNewsQuery(clean);
    try {
      const res = await fetch(`/api/local/news?query=${encodeURIComponent(clean)}`);
      if (!res.ok) throw new Error('News unavailable');
      const data = (await res.json()) as { articles?: NewsArticle[] };
      setArticles(Array.isArray(data.articles) ? data.articles : []);
    } catch {
      setNewsError('Could not reach live news feed.');
      setArticles([]);
    } finally {
      setNewsLoading(false);
    }
  }, []);

  // Automatically load weather & news when user activates area coordinates
  useEffect(() => {
    if (!coords) return;
    void fetchWeather(coords.lat, coords.lon);

    const queryCandidate =
      coords.area && !coords.area.startsWith('Sector (')
        ? coords.area
        : '';
    if (queryCandidate) {
      setNewsQuery(queryCandidate);
      void fetchNews(queryCandidate);
    }
  }, [coords, fetchWeather, fetchNews]);

  const handleNewsSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (newsQuery.trim()) void fetchNews(newsQuery);
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Weather & Alerts */}
      <div className="lg:col-span-5 rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CloudRain className="w-4 h-4 text-tactical-cyan shrink-0" aria-hidden="true" />
            <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan">
              Local Weather &amp; Alerts
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded border border-tactical-border bg-tactical-surface p-0.5 text-[11px] font-mono">
              {(['C', 'F'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-1.5 py-0.5 rounded transition ${
                    unit === u ? 'bg-tactical-elevated text-white' : 'text-tactical-muted hover:text-slate-200'
                  }`}
                >
                  °{u}
                </button>
              ))}
            </div>
            {coords && (
              <button
                type="button"
                onClick={() => void fetchWeather(coords.lat, coords.lon)}
                disabled={weatherLoading}
                className="p-1.5 rounded border border-tactical-border bg-tactical-surface text-tactical-muted hover:text-white transition disabled:opacity-50"
                title="Refresh weather"
                aria-label="Refresh weather"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {!coords ? (
          <div className="flex-1 rounded-lg border border-dashed border-tactical-border bg-tactical-surface/50 p-5 flex items-center justify-center text-center">
            <p className="text-xs font-mono text-tactical-muted leading-relaxed">
              Click <span className="text-slate-200">Detect My Area</span> (or set manual coordinates) above to load live local weather conditions and severe weather alerts.
            </p>
          </div>
        ) : weatherLoading && !weather ? (
          <div className="space-y-2 py-4">
            <div className="h-8 w-28 rounded bg-tactical-surface animate-pulse" />
            <div className="h-4 w-48 rounded bg-tactical-surface animate-pulse" />
            <div className="h-14 w-full rounded bg-tactical-surface animate-pulse" />
          </div>
        ) : weatherError ? (
          <p className="text-xs font-mono text-tactical-amber py-3">{weatherError}</p>
        ) : weather ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-3xl font-bold text-white tabular-nums">
                  {formatTemp(weather.current.tempC)}
                </div>
                <p className="text-xs font-mono text-slate-300 mt-0.5">
                  {weather.current.condition} · Feels {formatTemp(weather.current.feelsLikeC)}
                </p>
              </div>
              <span className="text-[11px] font-mono text-tactical-muted">
                {coords.area}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-tactical-border text-xs font-mono">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-tactical-muted">
                  <Droplets className="w-3 h-3" aria-hidden="true" />
                  <span>Humidity</span>
                </div>
                <div className="text-slate-200 tabular-nums">{weather.current.humidityPct}%</div>
              </div>
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-tactical-muted">
                  <Wind className="w-3 h-3" aria-hidden="true" />
                  <span>Wind</span>
                </div>
                <div className="text-slate-200 tabular-nums">
                  {Math.round(weather.current.windKmh)} km/h
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-tactical-muted">
                  <CloudRain className="w-3 h-3" aria-hidden="true" />
                  <span>Rain (6h)</span>
                </div>
                <div className="text-slate-200 tabular-nums">{weather.current.peakPrecipPct}%</div>
              </div>
            </div>

            {/* Active Weather Alerts & Advisories */}
            <div className="space-y-2 pt-2 border-t border-tactical-border">
              <span className="block text-[11px] font-mono text-tactical-muted">
                Active alerts &amp; advisories ({weather.alerts.length})
              </span>

              {weather.alerts.length === 0 ? (
                <p className="text-xs font-mono text-emerald-400">
                  No active weather alerts reported for your area.
                </p>
              ) : (
                <div className="space-y-2">
                  {weather.alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`rounded-lg border p-2.5 space-y-1 text-xs ${
                        alert.severity === 'high'
                          ? 'border-tactical-danger/40 bg-tactical-danger/10 text-rose-200'
                          : alert.severity === 'moderate'
                            ? 'border-tactical-amber/40 bg-tactical-amber/10 text-amber-200'
                            : 'border-tactical-cyan/30 bg-tactical-cyan/5 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {alert.title}
                        </span>
                        <span className="opacity-80 shrink-0">
                          {alert.source === 'official' ? 'Official' : 'Advisory'}
                        </span>
                      </div>
                      <p className="text-xs opacity-90 leading-relaxed">{alert.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Local News */}
      <div className="lg:col-span-7 rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-tactical-amber shrink-0" aria-hidden="true" />
            <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-amber">
              Local News
            </h2>
          </div>

          {activeNewsQuery && (
            <button
              type="button"
              onClick={() => void fetchNews(activeNewsQuery)}
              disabled={newsLoading}
              className="p-1.5 rounded border border-tactical-border bg-tactical-surface text-tactical-muted hover:text-white transition disabled:opacity-50"
              title="Refresh local news"
              aria-label="Refresh local news"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${newsLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {/* Editable city / area news query */}
        <form onSubmit={handleNewsSearch} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-tactical-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={newsQuery}
              onChange={(e) => setNewsQuery(e.target.value)}
              placeholder="Enter your city or neighborhood (e.g. Dhaka, Austin, Seattle)..."
              className="w-full rounded-lg border border-tactical-border bg-tactical-surface pl-8 pr-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>
          <button
            type="submit"
            disabled={newsLoading || !newsQuery.trim()}
            className="px-3.5 py-2 rounded-lg bg-tactical-elevated hover:bg-tactical-border border border-tactical-border text-xs font-mono text-slate-200 transition disabled:opacity-50 whitespace-nowrap"
          >
            Load News
          </button>
        </form>

        {newsLoading && articles.length === 0 ? (
          <div className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-tactical-surface animate-pulse" />
            ))}
          </div>
        ) : newsError ? (
          <p className="text-xs font-mono text-tactical-amber py-3">{newsError}</p>
        ) : articles.length === 0 ? (
          <div className="flex-1 rounded-lg border border-dashed border-tactical-border bg-tactical-surface/50 p-5 flex items-center justify-center text-center">
            <p className="text-xs font-mono text-tactical-muted leading-relaxed">
              {activeNewsQuery
                ? `No recent local news articles returned for "${activeNewsQuery}".`
                : 'Detect your area above or enter your city to fetch live local news headlines.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-tactical-border/70 rounded-lg border border-tactical-border bg-tactical-surface overflow-hidden max-h-[340px] overflow-y-auto">
            {articles.map((article, idx) => (
              <a
                key={`${article.link}-${idx}`}
                href={article.link}
                target="_blank"
                rel="noopener noreferrer"
                className="group block px-3.5 py-2.5 hover:bg-tactical-elevated/60 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-slate-100 group-hover:text-tactical-cyan leading-snug">
                    {article.title}
                  </span>
                  <ExternalLink
                    className="w-3.5 h-3.5 text-tactical-muted group-hover:text-tactical-cyan shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1 text-[11px] font-mono text-tactical-muted">
                  {article.source}
                  {article.pubDate ? ` · ${formatRelativeTime(article.pubDate)}` : ''}
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
