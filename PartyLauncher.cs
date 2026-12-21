using System;
using System.IO;
using System.Windows.Forms;
using System.Diagnostics;
using System.Drawing;
using System.Net.NetworkInformation;
using System.Linq;

class StartGame : Form {
  Process child;
  string link;
  Label status;
  Button net, copy, test;
  Color bg = Color.FromArgb(21, 15, 32), orange = Color.FromArgb(255, 144, 65);

  Label caption(string t, int y, int size, Color c) {
    var a = new Label {
      Text = t,
      ForeColor = c,
      AutoSize = false,
      Location = new Point(28, y),
      Size = new Size(484, 44),
      Font = new Font("Segoe UI", size, FontStyle.Regular)
    };
    Controls.Add(a);
    return a;
  }

  Button choice(string t, int y, bool hot) {
    var b = new Button {
      Text = t,
      Location = new Point(28, y),
      Size = new Size(484, 56),
      BackColor = hot ? orange : Color.FromArgb(58, 38, 86),
      ForeColor = hot ? bg : Color.White,
      Font = new Font("Segoe UI", 14, FontStyle.Bold),
      Cursor = Cursors.Hand,
      FlatStyle = FlatStyle.Flat
    };
    b.FlatAppearance.BorderSize = 0;
    Controls.Add(b);
    return b;
  }

  string findNode() {
    string localNode = Path.Combine(
      Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
      "Programs", "node", "node.exe"
    );
    return File.Exists(localNode) ? localNode : "node.exe";
  }

  void open(string url) {
    try {
      Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    } catch (Exception e) {
      MessageBox.Show(e.Message);
    }
  }

  bool radminUp() {
    return NetworkInterface.GetAllNetworkInterfaces().Any(a =>
      a.Name.Equals("Radmin VPN", StringComparison.OrdinalIgnoreCase) &&
      a.OperationalStatus == OperationalStatus.Up);
  }

  void network(bool local) {
    Button launch = local ? test : net;
    if (child != null && !child.HasExited) {
      if (link != null) open(link);
      return;
    }
    if (!local && !radminUp()) {
      status.Text = "Включи Radmin VPN и подключись к сети друзей.";
      return;
    }
    try {
      link = null;
      status.Text = "Запускаю сервер…";
      test.Enabled = net.Enabled = false;
      child = new Process();
      child.StartInfo = new ProcessStartInfo(findNode(), local ? "server.js --local --launcher" : "server.js --launcher") {
        UseShellExecute = false,
        CreateNoWindow = true,
        RedirectStandardOutput = true,
        StandardOutputEncoding = System.Text.Encoding.UTF8
      };
      child.EnableRaisingEvents = true;
      child.OutputDataReceived += (s, e) => {
        if (e.Data == null || !IsHandleCreated || IsDisposed) return;
        if (e.Data.StartsWith("HUB ")) {
          var parts = e.Data.Split(' ');
          string url = parts.Length > 1 ? parts[1] : null;
          string rooms = parts.Length > 2 ? parts[2] : "0";
          string humans = parts.Length > 3 ? parts[3] : "0";
          bool firstOpen = link == null && url != null;
          if (url != null) link = url;
          BeginInvoke((Action)(() => {
            if (!local && link != null) {
              copy.Visible = true;
              copy.Text = "Скопировать адрес сервера";
            }
            launch.Text = local ? "Открыть локальный тест" : "Открыть главное меню";
            launch.Enabled = true;
            status.Text = (local ? "Локальный тест: " : "Сервер работает: ") + "комнат " + rooms + ", игроков " + humans + ".";
            if (firstOpen) open(link);
          }));
        }
      };
      child.Exited += (s, e) => {
        if (!IsDisposed && IsHandleCreated) BeginInvoke((Action)(() => {
          copy.Visible = false;
          test.Enabled = net.Enabled = true;
          test.Text = "Локальный тест на 1–5 игроков";
          net.Text = "Запустить сервер (Radmin VPN)";
          status.Text = local ? "Проверь, свободен ли порт 18746." : "Сервер остановлен. Проверь Radmin VPN и порт 18745.";
        }));
      };
      child.Start();
      child.BeginOutputReadLine();
    } catch {
      child = null;
      test.Enabled = net.Enabled = true;
      status.Text = "Не удалось запустить Node.js. Проверь установку.";
    }
  }

  StartGame() {
    Text = "Крутагидон • Локальный хостинг";
    AutoScaleMode = AutoScaleMode.Dpi;
    ClientSize = new Size(540, 541);
    FormBorderStyle = FormBorderStyle.FixedSingle;
    MaximizeBox = false;
    StartPosition = FormStartPosition.CenterScreen;
    BackColor = bg;

    caption("КРУТАГИДОН", 18, 24, orange).Font = new Font("Impact", 26, FontStyle.Italic);

    net = choice("Запустить сервер (Radmin VPN)", 88, true);
    net.Click += (s, e) => network(false);
    caption("Единая ссылка для друзей в Radmin: главное меню, комнаты, боты.", 151, 10, Color.Lavender);

    status = caption(radminUp() ? "Radmin VPN подключён" : "Включи Radmin VPN для игры с друзьями", 187, 11, orange);

    copy = choice("Скопировать адрес сервера", 231, false);
    copy.Visible = false;
    copy.Click += (s, e) => {
      try { Clipboard.SetText(link); copy.Text = "Адрес скопирован!"; }
      catch { copy.Text = "Скопируй адрес из главного меню"; }
    };

    test = choice("Локальный тест на 1–5 игроков", 300, false);
    test.Click += (s, e) => network(true);
    caption("База, дополнение и боты без VPN. Разные вкладки — разные игроки.", 363, 10, Color.Lavender);

    choice("Быстрая игра за двоих (офлайн)", 417, false).Click += (s, e) => open(Path.GetFullPath("Играть.html"));
    caption("Базовая игра в одной вкладке, без сервера.", 480, 10, Color.Lavender);

    FormClosing += (s, e) => {
      if (child != null && !child.HasExited) {
        if (MessageBox.Show("Остановить сервер? Комнаты и профили сохранятся.", "Крутагидон", MessageBoxButtons.YesNo) != DialogResult.Yes)
          e.Cancel = true;
        else
          child.Kill();
      }
    };
  }

  [STAThread]
  static void Main(string[] args) {
    Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);
    Application.EnableVisualStyles();
    if (!File.Exists("Играть.html") || !File.Exists("server.js") || !File.Exists("Карты/cards.json")) {
      MessageBox.Show("Запусти игру из папки проекта (рядом с server.js и Играть.html).");
      return;
    }
    using (var f = new StartGame()) {
      if (args.Length > 0 && args[0] == "--check") {
        Environment.ExitCode = f.Controls.Count == 9 ? 0 : 1;
        return;
      }
      Application.Run(f);
    }
  }
}
