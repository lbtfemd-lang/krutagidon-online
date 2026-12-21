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
  Color bg = Color.FromArgb(34, 22, 46), orange = Color.FromArgb(255, 184, 76);
  Color paper = Color.FromArgb(255, 241, 209);
  const string NetLabel = "Играть с друзьями в Radmin VPN";
  const string LocalLabel = "Локальная игра и боты";
  Bitmap banner;

  void LoadBanner() {
    try {
      using (var card = Image.FromFile(Path.Combine("Карты", "Крутагидон", "Фамильяры", "36426.png"))) {
        banner = new Bitmap(540, 127);
        using (var g = Graphics.FromImage(banner)) {
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
          int height = card.Width * 127 / 540;
          g.DrawImage(card, new Rectangle(0,0,540,127),
            new Rectangle(0, card.Width / 6, card.Width, height), GraphicsUnit.Pixel);
          using (var ink = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0,0,539,127),
                Color.FromArgb(246,23,14,32), Color.FromArgb(12,37,18,40), 0f))
            g.FillRectangle(ink,0,0,540,127);
          using (var dots = new SolidBrush(Color.FromArgb(42,19,10,27)))
            for (int x=0;x<540;x+=5)
              for (int y=0;y<127;y+=5) g.FillEllipse(dots,x,y,2,2);
        }
      }
    } catch (IOException) { } catch (ArgumentException) { } catch (UnauthorizedAccessException) { }
  }

  protected override void OnPaintBackground(PaintEventArgs e) {
    base.OnPaintBackground(e);
    float scale = ClientSize.Width / 540f;
    if (banner != null) e.Graphics.DrawImage(banner,0,0,ClientSize.Width,127*scale);
    using (var ink = new SolidBrush(Color.FromArgb(16, 11, 25))){
      e.Graphics.FillRectangle(ink,0,127*scale,ClientSize.Width,5*scale);
      foreach (Control c in Controls)
        if (c is Button && c.Visible)
          e.Graphics.FillRectangle(ink,c.Left+3,c.Top+4,c.Width,c.Height);
    }
  }

  protected override void Dispose(bool disposing) {
    if (disposing && banner != null) { banner.Dispose(); banner=null; }
    base.Dispose(disposing);
  }

  Label caption(string t, int y, int size, Color c) {
    var a = new Label {
      Text = t,
      ForeColor = c,
      AutoSize = false,
      Location = new Point(28, y),
      Size = new Size(484, 38),
      BackColor = Color.Transparent,
      Font = new Font("Segoe UI", size, FontStyle.Regular)
    };
    Controls.Add(a);
    return a;
  }

  Button choice(string t, int y, bool hot) {
    var b = new Button {
      Text = t,
      Location = new Point(28, y),
      Size = new Size(484, 49),
      BackColor = hot ? orange : Color.FromArgb(62, 40, 78),
      ForeColor = hot ? bg : paper,
      Font = hot ? new Font("Impact", 18, FontStyle.Italic) : new Font("Segoe UI", 12, FontStyle.Bold),
      Cursor = Cursors.Hand,
      FlatStyle = FlatStyle.Flat
    };
    b.FlatAppearance.BorderSize = 2;
    b.FlatAppearance.BorderColor = hot ? Color.FromArgb(17,12,25) : Color.FromArgb(151,102,161);
    b.FlatAppearance.MouseOverBackColor = hot ? Color.FromArgb(255,206,117) : Color.FromArgb(89,52,102);
    b.VisibleChanged += (sender, args) => Invalidate();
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
              copy.Text = "Копировать ссылку";
            }
            launch.Text = local ? "Открыть локальную игру" : "Открыть главное меню";
            launch.Enabled = true;
            status.Text = (local ? "Локальная игра · " : "Сервер работает · ") + "комнат " + rooms + ", игроков " + humans + ".";
            if (firstOpen) open(link);
          }));
        }
      };
      child.Exited += (s, e) => {
        if (!IsDisposed && IsHandleCreated) BeginInvoke((Action)(() => {
          copy.Visible = false;
          test.Enabled = net.Enabled = true;
          test.Text = LocalLabel;
          net.Text = NetLabel;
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
    Text = "Крутагидон • Выбор режима";
    AutoScaleMode = AutoScaleMode.Dpi;
    AutoScaleDimensions = new SizeF(96, 96);
    ClientSize = new Size(540, 513);
    DoubleBuffered = true;
    LoadBanner();
    FormBorderStyle = FormBorderStyle.FixedSingle;
    MaximizeBox = false;
    StartPosition = FormStartPosition.CenterScreen;
    BackColor = bg;

    var title = caption("КРУТАГИДОН", 39, 24, orange);
    title.Font = new Font("Impact", 33, FontStyle.Italic);
    title.Size = new Size(325,62);

    net = choice(NetLabel, 151, true);
    net.Click += (s, e) => network(false);
    caption("Открой лобби и отправь ссылку друзьям из своей сети.", 209, 10, paper);

    status = caption(radminUp() ? "Radmin VPN подключён" : "Включи Radmin VPN для игры с друзьями", 241, 11, orange);
    copy = choice("Копировать ссылку", 279, false);
    status.Size = new Size(285,57);
    copy.Location = new Point(319,239);
    copy.Size = new Size(193,43);
    copy.Font = new Font("Segoe UI", 11, FontStyle.Bold);
    copy.Visible = false;
    copy.Click += (s, e) => {
      try { Clipboard.SetText(link); copy.Text = "Адрес скопирован!"; }
      catch { copy.Text = "Ссылка есть в меню"; }
    };

    test = choice(LocalLabel, 298, false);
    test.Click += (s, e) => network(true);
    caption("Игра без VPN. Каждый игрок открывает свою вкладку.", 359, 10, paper);

    choice("Вдвоём за одним компьютером", 405, false).Click += (s, e) => open(Path.GetFullPath("Играть.html"));
    caption("Базовая игра в одной вкладке, без сервера.", 466, 10, paper);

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
