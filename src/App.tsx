import { useEffect, useState } from 'react';
import { useRoute, type Route } from './hub/router';
import { HomePage, CalendarPage, StandingsPage, DriverPage, TeamPage } from './hub/ui/HubPages';
import { WeekendPage } from './hub/ui/WeekendPage';
import { LabPage } from './ui/LabPage';
import { HowItWorks } from './ui/HowItWorks';
import { SocialPage } from './social/SocialPage';
import { NewsletterPage } from './newsletter/NewsletterPage';

type Theme = 'system' | 'light' | 'dark';

function readTheme(): Theme {
  try {
    const t = localStorage.getItem('ers-theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

const NAV: { label: string; href: string; match: Route['page'][] }[] = [
  { label: 'Home', href: '#/', match: ['home'] },
  { label: 'Races', href: '#/calendar', match: ['calendar', 'race'] },
  { label: 'Standings', href: '#/standings', match: ['standings', 'driver', 'team'] },
  { label: 'Telemetry Lab', href: '#/lab', match: ['lab'] },
  { label: 'How it works', href: '#/how', match: ['how'] },
];

export function App() {
  const route = useRoute();
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ers-theme', theme);
    } catch {
      /* private mode */
    }
  }, [theme]);

  useEffect(() => {
    const titles: Partial<Record<Route['page'], string>> = {
      lab: 'Telemetry Lab',
      how: 'How it works',
      calendar: 'Races',
      standings: 'Standings',
    };
    const t = titles[route.page];
    document.title = t ? `${t} · Pit Wall Lab` : 'Pit Wall Lab';
  }, [route]);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="stripe" aria-hidden />
          <h1>Pit Wall Lab</h1>
        </a>
        <nav className="mainnav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} aria-current={n.match.includes(route.page) ? 'page' : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <button
          className="icon-btn"
          onClick={() => setTheme(theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system')}
          title="Colour scheme"
        >
          {theme === 'system' ? 'Auto' : theme === 'dark' ? 'Dark' : 'Light'}
        </button>
      </header>

      <Page route={route} />

      <footer className="footer">
        Pit Wall Lab is an unofficial fan project, not associated with Formula 1, the FIA or any team. Data from{' '}
        <a href="https://openf1.org">OpenF1</a> (CC BY-NC-SA 4.0); derived data here is shared under the same licence. Power and drag are estimates
        from speed alone; battery charge is inferred, never measured. Non-commercial, free to use. <a href="#/social">Social kit</a> · <a href="#/newsletter">Newsletter draft</a>
      </footer>
    </div>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'home':
      return <HomePage />;
    case 'calendar':
      return <CalendarPage year={route.year} />;
    case 'race':
      return <WeekendPage year={route.year} meeting={route.meeting} session={route.session} />;
    case 'standings':
      return <StandingsPage year={route.year} />;
    case 'driver':
      return <DriverPage year={route.year} n={route.n} />;
    case 'team':
      return <TeamPage year={route.year} team={route.team} />;
    case 'lab':
      return <LabPage refs={route.refs} />;
    case 'how':
      return (
        <main>
          <HowItWorks />
        </main>
      );
    case 'social':
      return <SocialPage year={route.year} sessionKey={route.key} />;
    case 'newsletter':
      return <NewsletterPage year={route.year} meeting={route.key} />;
  }
}
