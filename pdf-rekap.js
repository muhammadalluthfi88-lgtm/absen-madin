// Pembuat PDF rekap kehadiran bulanan (A4 landscape). Memakai jsPDF + jsPDF-AutoTable (folder vendor/).
// Kolom Minggu dan hari libur diberi warna merah.
(function (root) {
  var BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  var HARI2 = ["Mg","Sn","Sl","Rb","Km","Jm","Sb"];
  var NAVY = [23, 59, 112], RED = [198, 40, 40], RED_SOFT = [250, 205, 205];

  // Font bawaan PDF tidak memuat tanda kutip melengkung; ganti ke versi lurus.
  function t(s) {
    return String(s == null ? "" : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-");
  }
  function bulanLabel(ym) { return BULAN[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4); }
  function tglPendek(ymd) { return Number(ymd.slice(8, 10)) + " " + BULAN[Number(ymd.slice(5, 7)) - 1].slice(0, 3); }

  // items: [{ kelas: "Kelas 1", res: <hasil aksi report> }]; opt: { bulan: "2026-12", pencetak: "Nama", dicetak: "19 Des 2026" }
  function buildRekapPdf(jsPDF, items, opt) {
    var doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    var pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
    var M = 8, usable = pageW - M * 2;

    items.forEach(function (it, idx) {
      if (idx > 0) doc.addPage();
      var res = it.res, dates = res.dates, n = dates.length;

      doc.setTextColor(24, 38, 59);
      doc.setFont("helvetica", "bold"); doc.setFontSize(13);
      doc.text("REKAP KEHADIRAN SANTRI", M, 12);
      doc.setFont("helvetica", "normal"); doc.setFontSize(10);
      doc.text("MADIN TA'LIMUT TAQWA", M, 17.5);
      doc.setFont("helvetica", "bold");
      doc.text(t(it.kelas) + "  |  " + bulanLabel(opt.bulan), M, 23);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      doc.text("Hari efektif: " + res.efektif + " hari", pageW - M, 23, { align: "right" });

      var noW = 7, nameW = 46, totW = 7, dayW = (usable - noW - nameW - totW * 4) / n;
      var head1 = [{ content: "No", rowSpan: 2 }, { content: "Nama Santri", rowSpan: 2 }];
      var head2 = [];
      dates.forEach(function (d) {
        head1.push({ content: String(d.d) });
        head2.push({ content: HARI2[d.dow], styles: { fontSize: 5 } });
      });
      ["H", "S", "I", "A"].forEach(function (k) { head1.push({ content: k, rowSpan: 2 }); });

      var body = res.report.map(function (r, i) {
        var row = [String(i + 1), t(r.nama_santri)];
        dates.forEach(function (d) { row.push(r.days[d.d] || ""); });
        row.push(String(r.H), String(r.S), String(r.I), String(r.A));
        return row;
      });
      if (!body.length) body.push(["", "Belum ada data santri.", ...new Array(n + 4).fill("")]);

      var colStyles = { 0: { cellWidth: noW }, 1: { cellWidth: nameW, halign: "left" } };
      for (var c = 0; c < n; c++) colStyles[2 + c] = { cellWidth: dayW };
      for (var k = 0; k < 4; k++) colStyles[2 + n + k] = { cellWidth: totW, fontStyle: "bold" };

      doc.autoTable({
        head: [head1, head2], body: body, startY: 27, margin: { left: M, right: M, bottom: 14 },
        theme: "grid", tableWidth: usable, columnStyles: colStyles,
        styles: { font: "helvetica", fontSize: 7, cellPadding: { top: 0.9, bottom: 0.9, left: 0.6, right: 0.6 },
          lineWidth: 0.1, lineColor: [150, 160, 175], halign: "center", valign: "middle", textColor: [24, 38, 59], overflow: "ellipsize" },
        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", halign: "center" },
        didParseCell: function (data) {
          var ci = data.column.index;
          if (ci < 2 || ci >= 2 + n) return;
          var d = dates[ci - 2];
          if (!d || !d.libur) return;
          if (data.section === "head") { data.cell.styles.fillColor = RED; data.cell.styles.textColor = 255; }
          else if (data.section === "body") { data.cell.styles.fillColor = RED_SOFT; }
        }
      });

      var y = doc.lastAutoTable.finalY + 5;
      var libur = dates.filter(function (d) { return d.libur && !d.minggu; })
        .map(function (d) { return tglPendek(d.tanggal) + " (" + t(d.ket) + ")"; });
      var lines = [
        "Keterangan: H = Hadir, S = Sakit, I = Izin, A = Alpa. Kolom merah = hari Minggu / hari libur (tidak dihitung dalam total).",
        "Hari libur selain Minggu: " + (libur.length ? libur.join(", ") : "-")
      ];
      doc.setFontSize(8); doc.setFont("helvetica", "normal");
      var wrapped = doc.splitTextToSize(lines.join("\n"), usable);
      if (y + wrapped.length * 3.6 > pageH - 12) { doc.addPage(); y = 14; }
      doc.text(wrapped, M, y);
    });

    var total = doc.getNumberOfPages();
    for (var p = 1; p <= total; p++) {
      doc.setPage(p); doc.setFontSize(7); doc.setTextColor(115, 129, 151);
      doc.text("Dicetak " + t(opt.dicetak || "") + (opt.pencetak ? " oleh " + t(opt.pencetak) : ""), M, pageH - 6);
      doc.text("Halaman " + p + " / " + total, pageW - M, pageH - 6, { align: "right" });
    }
    return doc;
  }

  root.buildRekapPdf = buildRekapPdf;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildRekapPdf: buildRekapPdf };
})(typeof window !== "undefined" ? window : globalThis);
