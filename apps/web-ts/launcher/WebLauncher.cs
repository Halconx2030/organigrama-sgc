using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;

namespace SgcOrgChartWebLauncher
{
    internal static class Program
    {
        private const int PreferredPort = 18765;
        private const string HeartbeatScript =
            "<script>(function(){setInterval(function(){fetch('/__ping',{cache:'no-store'}).catch(function(){});},2000);" +
            "window.addEventListener('beforeunload',function(){if(navigator.sendBeacon){navigator.sendBeacon('/__bye');}});})();</script>";

        private static readonly object StateLock = new object();
        private static bool _hasConnected;
        private static DateTime _lastActivityUtc = DateTime.UtcNow;
        private static DateTime? _byeAtUtc;

        [STAThread]
        private static int Main(string[] args)
        {
            bool smokeTest = Array.Exists(
                args,
                a => string.Equals(a, "--smoke-test", StringComparison.OrdinalIgnoreCase)
            );

            // Si ya hay una instancia activa en el puerto preferido, abrir ventana apuntando a ella y salir
            if (!smokeTest && IsExistingServerAlive(PreferredPort))
            {
                OpenAppWindow("http://127.0.0.1:" + PreferredPort + "/");
                return 0;
            }

            byte[] htmlBytes = InjectHeartbeat(LoadEmbeddedHtml());
            int port = FindAvailablePort(PreferredPort);
            string baseUrl = "http://127.0.0.1:" + port + "/";

            using (var listener = new HttpListener())
            {
                listener.Prefixes.Add(baseUrl);
                listener.Start();

                var serverCts = new CancellationTokenSource();
                var serverThread = new Thread(() => ServeLoop(listener, htmlBytes, serverCts.Token));
                serverThread.IsBackground = true;
                serverThread.Start();

                try
                {
                    if (smokeTest)
                    {
                        return RunSmokeTest(baseUrl);
                    }

                    OpenAppWindow(baseUrl);
                    WaitForWindowLifecycle();
                    return 0;
                }
                finally
                {
                    serverCts.Cancel();
                    try
                    {
                        listener.Stop();
                    }
                    catch
                    {
                        // Ignorar error al cerrar el listener
                    }
                }
            }
        }

        private static byte[] LoadEmbeddedHtml()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("index.html"))
            {
                if (stream == null)
                {
                    throw new InvalidOperationException("No se encontró el recurso embebido index.html.");
                }
                using (var ms = new MemoryStream())
                {
                    stream.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        private static byte[] InjectHeartbeat(byte[] rawBytes)
        {
            string html = Encoding.UTF8.GetString(rawBytes);
            int bodyCloseIdx = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
            string patched = bodyCloseIdx >= 0
                ? html.Insert(bodyCloseIdx, HeartbeatScript)
                : html + HeartbeatScript;
            return Encoding.UTF8.GetBytes(patched);
        }

        private static bool IsExistingServerAlive(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/__ping");
                req.Timeout = 500;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return (int)resp.StatusCode == 204 || (int)resp.StatusCode == 200;
                }
            }
            catch
            {
                return false;
            }
        }

        private static int FindAvailablePort(int preferred)
        {
            try
            {
                var probe = new TcpListener(IPAddress.Loopback, preferred);
                probe.Start();
                probe.Stop();
                return preferred;
            }
            catch
            {
                var fallback = new TcpListener(IPAddress.Loopback, 0);
                fallback.Start();
                int port = ((IPEndPoint)fallback.LocalEndpoint).Port;
                fallback.Stop();
                return port;
            }
        }

        private static void ServeLoop(HttpListener listener, byte[] htmlBytes, CancellationToken token)
        {
            while (!token.IsCancellationRequested && listener.IsListening)
            {
                try
                {
                    HttpListenerContext ctx = listener.GetContext();
                    string path = ctx.Request.Url != null ? ctx.Request.Url.AbsolutePath : "/";

                    if (string.Equals(path, "/__ping", StringComparison.OrdinalIgnoreCase))
                    {
                        lock (StateLock)
                        {
                            _hasConnected = true;
                            _lastActivityUtc = DateTime.UtcNow;
                            _byeAtUtc = null;
                        }
                        ctx.Response.StatusCode = 204;
                        ctx.Response.Close();
                        continue;
                    }

                    if (string.Equals(path, "/__bye", StringComparison.OrdinalIgnoreCase))
                    {
                        lock (StateLock)
                        {
                            _byeAtUtc = DateTime.UtcNow;
                        }
                        ctx.Response.StatusCode = 204;
                        ctx.Response.Close();
                        continue;
                    }

                    lock (StateLock)
                    {
                        _hasConnected = true;
                        _lastActivityUtc = DateTime.UtcNow;
                        _byeAtUtc = null;
                    }

                    ctx.Response.ContentType = "text/html; charset=utf-8";
                    ctx.Response.ContentLength64 = htmlBytes.Length;
                    ctx.Response.StatusCode = 200;
                    ctx.Response.OutputStream.Write(htmlBytes, 0, htmlBytes.Length);
                    ctx.Response.OutputStream.Close();
                }
                catch
                {
                    if (token.IsCancellationRequested) break;
                }
            }
        }

        private static void WaitForWindowLifecycle()
        {
            DateTime startUtc = DateTime.UtcNow;
            while (true)
            {
                Thread.Sleep(400);
                DateTime now = DateTime.UtcNow;
                lock (StateLock)
                {
                    if (!_hasConnected)
                    {
                        if ((now - startUtc).TotalSeconds > 30)
                        {
                            return;
                        }
                        continue;
                    }

                    if (_byeAtUtc.HasValue && (now - _byeAtUtc.Value).TotalSeconds >= 3)
                    {
                        return;
                    }

                    if ((now - _lastActivityUtc).TotalSeconds >= 12)
                    {
                        return;
                    }
                }
            }
        }

        private static int RunSmokeTest(string baseUrl)
        {
            using (var client = new WebClient())
            {
                client.Encoding = Encoding.UTF8;
                string body = client.DownloadString(baseUrl);
                if (!body.Contains("Gestor de Organigrama SGC") || !body.Contains("/__ping"))
                {
                    return 2;
                }
            }

            var pingReq = (HttpWebRequest)WebRequest.Create(baseUrl + "__ping");
            using (var pingResp = (HttpWebResponse)pingReq.GetResponse())
            {
                return (int)pingResp.StatusCode == 204 ? 0 : 3;
            }
        }

        private static void OpenAppWindow(string baseUrl)
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string profileDir = Path.Combine(exeDir, "data", "web_profile");
            Directory.CreateDirectory(profileDir);

            string browserPath = FindChromiumBrowser();
            if (!string.IsNullOrEmpty(browserPath))
            {
                var psi = new ProcessStartInfo
                {
                    FileName = browserPath,
                    Arguments = "--app=" + baseUrl + " --user-data-dir=\"" + profileDir + "\" --new-window",
                    UseShellExecute = false
                };
                Process.Start(psi);
                return;
            }

            Process.Start(new ProcessStartInfo { FileName = baseUrl, UseShellExecute = true });
        }

        private static string FindChromiumBrowser()
        {
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe")
            };

            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path))
                {
                    return path;
                }
            }
            return string.Empty;
        }
    }
}
