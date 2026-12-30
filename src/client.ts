import { type App, requestUrl } from "obsidian";
import { type Framework, frameworkFile, frameworksFile, site, type SiteFile, type Summary } from "./site.ts";

const day = 24 * 60 * 60 * 1000;
const seconds = 20;

interface Copy<T> {
  read: number;
  data: T;
}

/** Reads the public files of comply.wiki. It sends nothing but the name and the version of the plugin. */
export class Client {
  private readonly app: App;
  private readonly version: string;
  private readonly open = new Map<string, Promise<unknown>>();

  constructor(app: App, version: string) {
    this.app = app;
    this.version = version;
  }

  /** The file as it is on the site now. */
  async read<T>(file: SiteFile<T>): Promise<T> {
    let request = this.open.get(file.path);
    if (!request) {
      request = this.request(file.path).finally(() => this.open.delete(file.path));
      this.open.set(file.path, request);
    }
    const data = await request;
    if (!file.accepts(data))
      throw new Error(
        "comply.wiki sent data that this version of the plugin cannot read. Update the plugin under Settings, Community plugins.",
      );
    this.app.saveLocalStorage(this.key(file.path), { read: Date.now(), data } satisfies Copy<T>);
    return data;
  }

  /** The file from this device when it is less than a day old, or when the site does not answer. */
  async recent<T>(file: SiteFile<T>): Promise<T> {
    const copy = this.copy(file);
    if (copy && Date.now() - copy.read < day) return copy.data;
    try {
      return await this.read(file);
    } catch (error) {
      if (copy) return copy.data;
      throw error;
    }
  }

  /** The names of the frameworks and the frameworks that the slugs name. */
  async progressData(slugs: readonly string[]): Promise<Framework[]> {
    const { frameworks } = await this.recent(frameworksFile);
    const unknown = slugs.filter((slug) => !frameworks.some((framework) => framework.slug === slug));
    if (unknown.length) throw new Error(unknownText(unknown, frameworks));
    return Promise.all(slugs.map((slug) => this.recent(frameworkFile(slug))));
  }

  private copy<T>(file: SiteFile<T>): Copy<T> | undefined {
    const copy = this.app.loadLocalStorage(this.key(file.path)) as Partial<Copy<unknown>> | null;
    return typeof copy?.read === "number" && file.accepts(copy.data) ? { read: copy.read, data: copy.data } : undefined;
  }

  private key = (path: string) => `comply-wiki:${path}`;

  private async request(path: string): Promise<unknown> {
    const answer = requestUrl({
      url: site + path,
      headers: { "User-Agent": `comply-wiki-obsidian/${this.version}` },
      throw: false,
    }).catch(() => undefined);
    const timeout = new Promise<undefined>((resolve) => window.setTimeout(resolve, seconds * 1000));
    const response = await Promise.race([answer, timeout]);
    if (!response) throw new Error("Cannot reach comply.wiki. Check your connection, then try again.");
    if (response.status !== 200)
      throw new Error(`comply.wiki answered with the error ${response.status}. Try again in some minutes.`);
    try {
      return response.json as unknown;
    } catch {
      throw new Error("The answer did not come from comply.wiki. Sign in to your network, then try again.");
    }
  }
}

const unknownText = (unknown: readonly string[], frameworks: readonly Summary[]) =>
  `comply.wiki has no framework with the name ${unknown.join(", ")}. Use one of these: ${frameworks.map(({ slug }) => slug).join(", ")}.`;
