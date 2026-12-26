// Windows launcher: serves the built studio from inside the .exe on this computer only, and shows it
// in an app window of Edge or Chrome, whose engine does the rendering and video encoding.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Generative Visual Studio")]
[assembly: AssemblyProduct("Generative Visual Studio")]
[assembly: AssemblyVersion("1.1.0.0")]

static class Launcher
{
    const string Name = "Generative Visual Studio";
    // Fixed, because the browser files saved presets under the address including the port.
    const int Port = 47813;
    static readonly string Url = "http://localhost:" + Port + "/";

    [STAThread]
    static int Main()
    {
        bool first;
        using (new Mutex(true, "GenerativeVisualStudio.Launcher", out first))
        {
            string browser = FindBrowser();
            // A copy is already serving: open another window on it.
            if (!first) { Open(browser); return 0; }

            var server = new HttpListener();
            server.Prefixes.Add(Url);
            try { server.Start(); }
            catch (HttpListenerException e)
            {
                MessageBox.Show("The studio couldn't start because port " + Port + " is in use by another program.\n\n" + e.Message,
                    Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            var thread = new Thread(() => Serve(server)) { IsBackground = true };
            thread.Start();

            Process window = Open(browser);
            if (window != null) window.WaitForExit();
            else MessageBox.Show("The studio is open in your web browser.\n\nTo save videos, install Google Chrome or Microsoft Edge and open the studio again.\n\nKeep this message open while you work. Clicking OK closes the studio.", Name);
            server.Close();
            return 0;
        }
    }

    static Process Open(string browser)
    {
        if (browser == null) { Process.Start(Url); return null; }
        // Its own profile keeps the studio apart from normal browsing and ends the process with the window.
        string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GenerativeVisualStudio");
        return Process.Start(new ProcessStartInfo(browser,
            "--app=" + Url + " --user-data-dir=\"" + profile + "\" --window-size=1440,900 --no-first-run --no-default-browser-check --disable-background-mode")
            { UseShellExecute = false });
    }

    static string FindBrowser()
    {
        foreach (string exe in new[] { "msedge.exe", "chrome.exe" })
            foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
                using (RegistryKey key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                {
                    string path = key == null ? null : key.GetValue(null) as string;
                    if (path != null && File.Exists(path = path.Trim('"'))) return path;
                }
        // Not every install registers itself, so check the usual folders too.
        foreach (string dir in new[] { "ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA" })
            foreach (string exe in new[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" })
            {
                string path = Path.Combine(Environment.GetEnvironmentVariable(dir) ?? "", exe);
                if (File.Exists(path)) return path;
            }
        return null;
    }

    static void Serve(HttpListener server)
    {
        while (server.IsListening)
        {
            HttpListenerContext c;
            try { c = server.GetContext(); }
            catch (HttpListenerException) { return; }
            catch (ObjectDisposedException) { return; }
            try { Respond(c); }
            catch (Exception) { c.Response.Abort(); } // The window closed mid-request.
        }
    }

    static void Respond(HttpListenerContext c)
    {
        string path = c.Request.Url.AbsolutePath.TrimStart('/');
        if (path == "") path = "index.html";
        // Only files embedded at build time can be served.
        using (Stream file = Assembly.GetExecutingAssembly().GetManifestResourceStream("web/" + path))
        {
            if (file == null) { c.Response.StatusCode = 404; c.Response.Close(); return; }
            c.Response.ContentType = Mime(Path.GetExtension(path));
            c.Response.ContentLength64 = file.Length;
            // A newer .exe must not be shadowed by the previous version's page.
            c.Response.AddHeader("Cache-Control", "no-cache");
            if (c.Request.HttpMethod != "HEAD") file.CopyTo(c.Response.OutputStream);
            c.Response.Close();
        }
    }

    static string Mime(string ext)
    {
        switch (ext)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "text/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".svg": return "image/svg+xml";
            default: return "application/octet-stream";
        }
    }
}
