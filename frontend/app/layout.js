import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Script from "next/script";
import "./globals.css";

// Headings and the wordmark
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

// Interface and body text
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Code, data and step numbers
const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "AutoFlow",
  description: "Visual workflow automation",
};

export default function RootLayout({ children }) {
  return (
    // The font variables sit on <html> so that styles declared on :root can use them
    <html
      lang="en"
      className={`light ${spaceGrotesk.variable} ${inter.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
              try {
                document.documentElement.classList.add('light');
                localStorage.setItem('theme', 'light');
              } catch (e) {}
            })();`,
          }}
        />
      </head>
      <body
        className="antialiased"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
