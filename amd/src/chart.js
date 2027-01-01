// This file is part of Moodle - http://moodle.org/.
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

/**
 * Chart.js renderer for the Performance Graphs block.
 * @module     block_performance_graphs/chart
 * @copyright  2026 Ahmet Bülbül
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/chartjs', 'core/notification'], function(Chart, Notification) {
    'use strict';

    var instances = Object.create(null);
    var defaultColors = ['#0f6cbf', '#198754', '#ffc107', '#dc3545', '#6f42c1'];

    var parseHex = function(color) {
        if (typeof color !== 'string') {
            return {r: 15, g: 108, b: 191};
        }
        var hex = color.trim().replace('#', '');
        if (/^[0-9a-f]{3}$/i.test(hex)) {
            hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }
        if (!/^[0-9a-f]{6}$/i.test(hex)) {
            return {r: 15, g: 108, b: 191};
        }
        return {
            r: parseInt(hex.slice(0, 2), 16),
            g: parseInt(hex.slice(2, 4), 16),
            b: parseInt(hex.slice(4, 6), 16)
        };
    };

    var hexToRgba = function(color, alpha) {
        var rgb = parseHex(color);
        return 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + alpha + ')';
    };

    var mixHex = function(color, targetHex, weight) {
        var a = parseHex(color);
        var b = parseHex(targetHex);
        var w = Math.max(0, Math.min(1, weight));
        var r = Math.round(a.r + (b.r - a.r) * w);
        var g = Math.round(a.g + (b.g - a.g) * w);
        var bl = Math.round(a.b + (b.b - a.b) * w);
        var toHex = function(n) {
            var s = n.toString(16);
            return s.length < 2 ? '0' + s : s;
        };
        return '#' + toHex(r) + toHex(g) + toHex(bl);
    };

    var luminance = function(rgb) {
        var channel = function(c) {
            var s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
    };

    var parseCssColor = function(str) {
        if (typeof str !== 'string') {
            return null;
        }
        var trimmed = str.trim();
        if (!trimmed || trimmed === 'transparent' || trimmed === 'rgba(0, 0, 0, 0)') {
            return null;
        }
        if (trimmed[0] === '#') {
            return parseHex(trimmed);
        }
        var match = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (match) {
            return {
                r: Number(match[1]),
                g: Number(match[2]),
                b: Number(match[3])
            };
        }
        return null;
    };

    var isLightColor = function(color) {
        var rgb = parseCssColor(color) || parseHex(color);
        return luminance(rgb) > 0.45;
    };

    var theme = function(container) {
        var style = window.getComputedStyle(container);
        var card = container.closest('.block-performance-graphs-card');
        var cardStyle = card ? window.getComputedStyle(card) : style;
        var bodyBg = style.getPropertyValue('--bs-body-bg').trim() || cardStyle.backgroundColor || '#ffffff';
        var parsedBg = parseCssColor(bodyBg) || parseCssColor(window.getComputedStyle(document.body).backgroundColor) ||
            {r: 255, g: 255, b: 255};
        var isDark = luminance(parsedBg) < 0.35;
        var textColor = style.getPropertyValue('--bs-body-color').trim() ||
            (isDark ? '#f1f5f9' : '#0f172a');
        var mutedColor = style.getPropertyValue('--bs-secondary-color').trim() ||
            (isDark ? '#94a3b8' : '#64748b');
        var borderColor = style.getPropertyValue('--bs-border-color').trim() ||
            (isDark ? 'rgba(148, 163, 184, 0.24)' : '#e2e8f0');
        var surfaceColor = style.getPropertyValue('--bs-body-bg').trim() ||
            (parsedBg ? 'rgb(' + parsedBg.r + ', ' + parsedBg.g + ', ' + parsedBg.b + ')' : '#ffffff');

        return {
            surface: surfaceColor,
            text: textColor,
            muted: mutedColor,
            grid: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(148, 163, 184, 0.24)',
            border: borderColor,
            font: style.fontFamily || 'sans-serif',
            isDark: isDark,
            track: isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.18)',
            tooltipBg: isDark ? 'rgba(30, 41, 59, 0.96)' : 'rgba(255, 255, 255, 0.96)',
            tooltipBorder: isDark ? 'rgba(148, 163, 184, 0.28)' : '#e2e8f0'
        };
    };

    var getLabels = function(options) {
        var labels = Array.isArray(options.labels) ? options.labels :
            (options.xaxis && Array.isArray(options.xaxis.categories) ? options.xaxis.categories : []);
        return labels.map(function(label) { return Array.isArray(label) ? label.join(' ') : String(label || ''); });
    };

    var getSeries = function(options) {
        if (!Array.isArray(options.series)) { return []; }
        if (options.series.length && typeof options.series[0] === 'number') {
            return [{name: options.series_name || '', data: options.series}];
        }
        return options.series.map(function(series) {
            return {name: series.name || '', data: Array.isArray(series.data) ? series.data.map(function(value) {
                return value === null ? null : Number(value);
            }) : [], type: series.type || null};
        });
    };

    var getColors = function(options) {
        return Array.isArray(options.colors) && options.colors.length ? options.colors : defaultColors;
    };

    var getSuffix = function(options, series) {
        if (typeof options.value_suffix === 'string') {
            return options.value_suffix;
        }
        if (options.chart && options.chart.type === 'radialBar') {
            return '%';
        }
        if (series.length && typeof series[0].name === 'string' && series[0].name.indexOf('%') !== -1) {
            return '%';
        }
        return '';
    };

    var formatValue = function(value, suffix) {
        var num = Number(value);
        if (!Number.isFinite(num)) {
            return '';
        }
        var rounded = Math.round(num * 10) / 10;
        var text = String(rounded).replace(/\.0$/, '');
        return text + (suffix || '');
    };

    var destroy = function(id) {
        if (instances[id]) { instances[id].destroy(); delete instances[id]; }
    };

    var truncateText = function(ctx, text, maxWidth) {
        if (!text || ctx.measureText(text).width <= maxWidth) {
            return text;
        }
        var ellipsis = '…';
        var trimmed = text;
        while (trimmed.length > 1 && ctx.measureText(trimmed + ellipsis).width > maxWidth) {
            trimmed = trimmed.slice(0, -1);
        }
        return trimmed + ellipsis;
    };

    var drawRoundedRect = function(ctx, x, y, width, height, radius) {
        var r = Math.min(radius, width / 2, height / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + width - r, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + r);
        ctx.lineTo(x + width, y + height - r);
        ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        ctx.lineTo(x + r, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    };

    var createShadowPlugin = function(colorset, requested) {
        return {
            id: 'performanceGraphsShadow',
            beforeDatasetDraw: function(chart, args) {
                if (requested === 'pie' || (requested === 'radialBar' && chart.data.datasets.length > 1)) {
                    return;
                }
                var dataset = chart.data.datasets[args.index];
                if (!dataset) {
                    return;
                }
                if (Array.isArray(dataset.borderDash) && dataset.borderDash.length) {
                    return;
                }
                var ctx = chart.ctx;
                ctx.save();
                ctx.shadowBlur = 12;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 5;
                var isLine = requested === 'line' || requested === 'area' || dataset.type === 'line';
                if (isLine && typeof dataset.borderColor === 'string' && dataset.borderColor[0] === '#') {
                    ctx.shadowColor = hexToRgba(dataset.borderColor, colorset.isDark ? 0.42 : 0.28);
                } else {
                    ctx.shadowColor = colorset.isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(15, 23, 42, 0.12)';
                }
            },
            afterDatasetDraw: function(chart, args) {
                if (requested === 'pie' || (requested === 'radialBar' && chart.data.datasets.length > 1)) {
                    return;
                }
                var dataset = chart.data.datasets[args.index];
                if (!dataset || (Array.isArray(dataset.borderDash) && dataset.borderDash.length)) {
                    return;
                }
                chart.ctx.restore();
            }
        };
    };

    var createCrosshairPlugin = function(colorset) {
        return {
            id: 'performanceGraphsCrosshair',
            beforeDatasetsDraw: function(chart) {
                if (chart.config.type === 'doughnut' || chart.config.type === 'pie') {
                    return;
                }
                var active = chart.tooltip && typeof chart.tooltip.getActiveElements === 'function'
                    ? chart.tooltip.getActiveElements() : [];
                if (!active || !active.length || !chart.chartArea) {
                    return;
                }
                var x = active[0].element.x;
                var area = chart.chartArea;
                var ctx = chart.ctx;
                ctx.save();
                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.lineWidth = 1;
                ctx.strokeStyle = colorset.isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.28)';
                ctx.moveTo(x, area.top);
                ctx.lineTo(x, area.bottom);
                ctx.stroke();
                ctx.restore();
            }
        };
    };

    var createThresholdPlugin = function(options, colorset) {
        return {
            id: 'performanceGraphsThreshold',
            afterDatasetsDraw: function(chart) {
                if (!options.threshold || !chart.scales || !chart.scales.y || !chart.chartArea) {
                    return;
                }
                var threshold = options.threshold;
                var area = chart.chartArea;
                var y = chart.scales.y.getPixelForValue(threshold.value);
                if (!Number.isFinite(y) || y < area.top || y > area.bottom) {
                    return;
                }
                var passColor = threshold.pass_color || '#198754';
                var label = threshold.label || ('Pass: ' + formatValue(threshold.value, '%'));
                var ctx = chart.ctx;
                ctx.save();
                ctx.beginPath();
                ctx.setLineDash([6, 4]);
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = hexToRgba(passColor, 0.78);
                ctx.moveTo(area.left, y);
                ctx.lineTo(area.right, y);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.font = '600 11px ' + colorset.font;
                var textWidth = ctx.measureText(label).width;
                var padX = 7;
                var badgeW = textWidth + padX * 2;
                var badgeH = 20;
                var badgeX = area.right + 6;
                var badgeY = Math.max(area.top - badgeH / 2, Math.min(area.bottom - badgeH, y - badgeH / 2));
                drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 6);
                ctx.fillStyle = colorset.isDark ? mixHex(passColor, '#0f172a', 0.72) : mixHex(passColor, '#ffffff', 0.88);
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = hexToRgba(passColor, 0.55);
                ctx.stroke();

                ctx.fillStyle = colorset.isDark ? mixHex(passColor, '#ffffff', 0.65) : mixHex(passColor, '#0f172a', 0.35);
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);
                ctx.restore();
            }
        };
    };

    var createDataLabelsPlugin = function(requested, colorset, suffix, sliceColors) {
        return {
            id: 'performanceGraphsDataLabels',
            afterDatasetsDraw: function(chart) {
                if (!chart.chartArea) {
                    return;
                }
                var ctx = chart.ctx;
                var area = chart.chartArea;
                if (requested === 'bar') {
                    var barDatasets = [];
                    chart.data.datasets.forEach(function(ds, idx) {
                        if (ds.type !== 'line' && chart.isDatasetVisible(idx)) {
                            barDatasets.push({ds: ds, idx: idx});
                        }
                    });
                    if (barDatasets.length !== 1 || chart.data.labels.length > 12) {
                        return;
                    }
                    var barEntry = barDatasets[0];
                    var meta = chart.getDatasetMeta(barEntry.idx);
                    ctx.save();
                    ctx.font = '600 11.5px ' + colorset.font;
                    ctx.fillStyle = colorset.text;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    meta.data.forEach(function(element, i) {
                        var rawVal = barEntry.ds.data[i];
                        if (rawVal === null || !Number.isFinite(Number(rawVal))) {
                            return;
                        }
                        var text = formatValue(rawVal, suffix);
                        var posY = Math.max(area.top - 6, element.y - 6);
                        ctx.fillText(text, element.x, posY);
                    });
                    ctx.restore();
                } else if (requested === 'pie') {
                    var pieMeta = chart.getDatasetMeta(0);
                    var pieData = chart.data.datasets[0] ? chart.data.datasets[0].data : [];
                    var total = 0;
                    pieData.forEach(function(val, i) {
                        if ((!chart.getDataVisibility || chart.getDataVisibility(i)) && Number.isFinite(Number(val))) {
                            total += Number(val);
                        }
                    });
                    if (total <= 0) {
                        return;
                    }
                    ctx.save();
                    ctx.font = '600 12px ' + colorset.font;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    pieMeta.data.forEach(function(arc, i) {
                        if (chart.getDataVisibility && !chart.getDataVisibility(i)) {
                            return;
                        }
                        var value = Number(pieData[i]);
                        if (!Number.isFinite(value) || value / total < 0.09) {
                            return;
                        }
                        var angle = (arc.startAngle + arc.endAngle) / 2;
                        var r = arc.outerRadius * 0.62;
                        var x = arc.x + Math.cos(angle) * r;
                        var y = arc.y + Math.sin(angle) * r;
                        var sliceHex = sliceColors[i % sliceColors.length];
                        ctx.fillStyle = isLightColor(sliceHex) ? '#0f172a' : '#ffffff';
                        ctx.fillText(Math.round((value / total) * 100) + '%', x, y);
                    });
                    ctx.restore();
                }
            }
        };
    };

    var createRadialTrackPlugin = function(requested, colorset) {
        return {
            id: 'performanceGraphsRadialTrack',
            beforeDatasetDraw: function(chart, args) {
                if (requested !== 'radialBar') {
                    return;
                }
                var meta = chart.getDatasetMeta(args.index);
                var arc = meta && meta.data ? meta.data[0] : null;
                if (!arc || !(arc.outerRadius > arc.innerRadius)) {
                    return;
                }
                var ringCount = chart.data.datasets.length;
                var thickness = arc.outerRadius - arc.innerRadius;
                var gap = ringCount > 1 ? Math.min(7, Math.max(4, thickness * 0.28)) : 0;
                var drawWidth = Math.max(3, thickness - gap);
                var radius = (arc.innerRadius + arc.outerRadius) / 2;

                var ctx = chart.ctx;
                ctx.save();
                ctx.beginPath();
                ctx.arc(arc.x, arc.y, radius, 0, Math.PI * 2);
                ctx.lineWidth = drawWidth;
                ctx.strokeStyle = colorset.track;
                ctx.stroke();
                ctx.restore();

                if (gap > 0) {
                    meta._pgGap = gap;
                    meta.data.forEach(function(item) {
                        item.innerRadius += gap / 2;
                        item.outerRadius -= gap / 2;
                    });
                }
            },
            afterDatasetDraw: function(chart, args) {
                if (requested !== 'radialBar') {
                    return;
                }
                var meta = chart.getDatasetMeta(args.index);
                if (meta && meta._pgGap) {
                    var gap = meta._pgGap;
                    meta.data.forEach(function(item) {
                        item.innerRadius -= gap / 2;
                        item.outerRadius += gap / 2;
                    });
                    delete meta._pgGap;
                }
            }
        };
    };

    var createCenterTextPlugin = function(requested, options, colorset) {
        return {
            id: 'performanceGraphsCenterText',
            afterDraw: function(chart) {
                if (requested !== 'radialBar' || !chart.data.datasets.length) {
                    return;
                }
                var lastMeta = chart.getDatasetMeta(chart.data.datasets.length - 1);
                var innerArc = lastMeta && lastMeta.data ? lastMeta.data[0] : null;
                if (!innerArc || !innerArc.innerRadius) {
                    return;
                }
                var innerRadius = innerArc.innerRadius;
                var centerX = innerArc.x;
                var centerY = innerArc.y;
                var ctx = chart.ctx;
                ctx.save();
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';

                if (chart.data.datasets.length === 1) {
                    var val = Number(chart.data.datasets[0].data[0]) || 0;
                    var ringLabel = chart.data.datasets[0].label || '';
                    var valSize = Math.min(34, Math.max(18, Math.round(innerRadius * 0.44)));
                    ctx.fillStyle = colorset.text;
                    ctx.font = '700 ' + valSize + 'px ' + colorset.font;
                    ctx.fillText(formatValue(val, '%'), centerX, ringLabel ? centerY - 8 : centerY);
                    if (ringLabel && innerRadius >= 40) {
                        ctx.fillStyle = colorset.muted;
                        ctx.font = '500 12.5px ' + colorset.font;
                        ctx.fillText(truncateText(ctx, ringLabel, innerRadius * 1.65), centerX, centerY + valSize * 0.56);
                    }
                } else if (innerRadius >= 30) {
                    var sum = 0;
                    chart.data.datasets.forEach(function(ds) {
                        sum += Number(ds.data[0]) || 0;
                    });
                    var avg = sum / chart.data.datasets.length;
                    var avgSize = Math.min(26, Math.max(15, Math.round(innerRadius * 0.42)));
                    ctx.fillStyle = colorset.text;
                    ctx.font = '700 ' + avgSize + 'px ' + colorset.font;
                    ctx.fillText(Math.round(avg) + '%', centerX, centerY - 7);
                    ctx.fillStyle = colorset.muted;
                    ctx.font = '500 11.5px ' + colorset.font;
                    var avgLabel = options.average_label || 'Average';
                    ctx.fillText(truncateText(ctx, avgLabel, innerRadius * 1.65), centerX, centerY + avgSize * 0.58);
                }
                ctx.restore();
            }
        };
    };

    var renderCallout = function(container, options, id) {
        var callout = container.parentElement.parentElement.querySelector('.chart-stat-callout');
        if (!callout) {
            return;
        }
        if (!options._stat_callout) {
            callout.hidden = true;
            return;
        }
        document.getElementById(id + '-stat').textContent = options._stat_callout.value;
        document.getElementById(id + '-stat-label').textContent = options._stat_callout.label;
        callout.hidden = false;
    };

    var renderTable = function(container, labels, series, options, suffix) {
        var details = document.createElement('details');
        details.className = 'chart-data';
        var summary = document.createElement('summary');
        summary.textContent = options.table_summary || 'View chart data';
        details.appendChild(summary);
        var table = document.createElement('table');
        table.className = 'table table-sm';
        var caption = document.createElement('caption');
        caption.textContent = options.table_caption || 'Chart data';
        table.appendChild(caption);
        var head = document.createElement('thead');
        var row = document.createElement('tr');
        var label = document.createElement('th');
        label.scope = 'col';
        label.textContent = options.category_label || 'Category';
        row.appendChild(label);
        series.forEach(function(item) {
            var cell = document.createElement('th');
            cell.scope = 'col';
            cell.textContent = item.name || options.value_label || 'Value';
            row.appendChild(cell);
        });
        head.appendChild(row);
        table.appendChild(head);
        var body = document.createElement('tbody');
        labels.forEach(function(labeltext, index) {
            var bodyrow = document.createElement('tr');
            var labelcell = document.createElement('th');
            labelcell.scope = 'row';
            labelcell.textContent = labeltext;
            bodyrow.appendChild(labelcell);
            series.forEach(function(item) {
                var cell = document.createElement('td');
                cell.textContent = Number.isFinite(item.data[index]) ? formatValue(item.data[index], suffix) : '';
                bodyrow.appendChild(cell);
            });
            body.appendChild(bodyrow);
        });
        table.appendChild(body);
        details.appendChild(table);
        container.appendChild(details);
    };

    var areaFill = function(color) {
        return function(context) {
            var chart = context.chart;
            if (!chart.chartArea) {
                return hexToRgba(color, 0.25);
            }
            var gradient = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
            gradient.addColorStop(0, hexToRgba(color, 0.42));
            gradient.addColorStop(0.65, hexToRgba(color, 0.12));
            gradient.addColorStop(1, hexToRgba(color, 0.01));
            return gradient;
        };
    };

    var barFill = function(pointColors, hover) {
        return function(context) {
            var chart = context.chart;
            var base = pointColors[context.dataIndex] || pointColors[0] || '#0f6cbf';
            if (!chart.chartArea) {
                return base;
            }
            var gradient = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
            gradient.addColorStop(0, mixHex(base, '#ffffff', hover ? 0.14 : 0.08));
            gradient.addColorStop(1, hexToRgba(base, hover ? 0.90 : 0.80));
            return gradient;
        };
    };

    var radialFill = function(ringColor, hover) {
        return function(context) {
            if (context.dataIndex !== 0) {
                return 'transparent';
            }
            var chart = context.chart;
            if (!chart.chartArea) {
                return ringColor;
            }
            var gradient = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
            gradient.addColorStop(0, mixHex(ringColor, '#ffffff', hover ? 0.20 : 0.14));
            gradient.addColorStop(1, ringColor);
            return gradient;
        };
    };

    var datasets = function(type, labels, series, options, colors, colorset) {
        if (type === 'pie') {
            var sliceColors = labels.map(function(unused, index) {
                return colors[index % colors.length];
            });
            return [{
                label: series[0].name,
                data: series[0].data,
                backgroundColor: function(context) {
                    var c = sliceColors[context.dataIndex] || colors[0];
                    var chart = context.chart;
                    if (!chart.chartArea) {
                        return c;
                    }
                    var g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
                    g.addColorStop(0, mixHex(c, '#ffffff', 0.10));
                    g.addColorStop(1, c);
                    return g;
                },
                hoverBackgroundColor: sliceColors.map(function(c) {
                    return mixHex(c, '#ffffff', 0.12);
                }),
                borderColor: colorset.surface,
                borderWidth: 3,
                hoverOffset: 10,
                radius: '92%'
            }];
        }
        var barSeriesCount = series.filter(function(item) {
            return item.type !== 'line';
        }).length;
        return series.map(function(item, seriesIndex) {
            var color = colors[seriesIndex % colors.length];
            var isLine = type !== 'bar' || item.type === 'line';
            var isOverlayLine = item.type === 'line' && (type === 'bar' || seriesIndex > 0);
            var points = item.data.map(function(value) {
                if (options.threshold && type === 'bar' && item.type !== 'line' &&
                        barSeriesCount === 1 && Number.isFinite(value)) {
                    return value >= options.threshold.value ? options.threshold.pass_color : options.threshold.fail_color;
                }
                return color;
            });
            if (isLine) {
                return {
                    label: item.name,
                    data: item.data,
                    type: item.type || undefined,
                    backgroundColor: (type === 'area' && !item.type) ? areaFill(color) : color,
                    borderColor: color,
                    borderWidth: isOverlayLine ? 2.5 : 3,
                    borderDash: isOverlayLine ? [6, 5] : [],
                    pointRadius: isOverlayLine ? 4 : 4.5,
                    pointHoverRadius: isOverlayLine ? 6.5 : 7,
                    pointBackgroundColor: colorset.surface,
                    pointBorderColor: color,
                    pointBorderWidth: 2.5,
                    pointHoverBackgroundColor: color,
                    pointHoverBorderColor: colorset.surface,
                    pointHoverBorderWidth: 2.5,
                    tension: isOverlayLine ? 0.38 : 0.4,
                    cubicInterpolationMode: 'monotone',
                    fill: type === 'area' && !item.type,
                    spanGaps: true,
                    order: item.type === 'line' ? 0 : 1
                };
            }
            return {
                label: item.name,
                data: item.data,
                backgroundColor: barFill(points, false),
                hoverBackgroundColor: barFill(points, true),
                borderColor: points,
                borderWidth: 0,
                borderRadius: {topLeft: 8, topRight: 8, bottomLeft: 2, bottomRight: 2},
                borderSkipped: 'bottom',
                maxBarThickness: 44,
                barPercentage: 0.66,
                categoryPercentage: 0.78,
                order: 1
            };
        });
    };

    var config = function(container, options, labels, series) {
        var requested = options.chart && options.chart.type ? options.chart.type : 'bar';
        var type = requested === 'radialBar' ? 'doughnut' : (requested === 'area' ? 'line' : requested);
        var colors = getColors(options);
        var colorset = theme(container);
        var suffix = getSuffix(options, series);
        var isPercent = suffix === '%';
        var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var sliceColors = labels.map(function(unused, index) {
            return colors[index % colors.length];
        });

        var result = {
            type: type,
            data: {
                labels: labels,
                datasets: datasets(requested === 'radialBar' ? 'pie' : requested,
                    labels, series, options, colors, colorset)
            },
            plugins: [
                createShadowPlugin(colorset, requested),
                createCrosshairPlugin(colorset),
                createThresholdPlugin(options, colorset),
                createDataLabelsPlugin(requested, colorset, suffix, sliceColors),
                createRadialTrackPlugin(requested, colorset),
                createCenterTextPlugin(requested, options, colorset)
            ],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                normalized: true,
                layout: {
                    padding: {
                        top: requested === 'bar' ? 24 : 10,
                        right: (requested === 'bar' && options.threshold) ? 80 : 12,
                        bottom: 4,
                        left: 4
                    }
                },
                animation: reduced ? false : {duration: 700, easing: 'easeOutQuart'},
                interaction: (type === 'doughnut' || type === 'pie') ? {mode: 'nearest', intersect: true} :
                    {mode: 'index', intersect: false},
                plugins: {
                    legend: {
                        display: requested !== 'bar' || series.length > 1,
                        position: 'bottom',
                        labels: {
                            color: colorset.text,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 8,
                            boxHeight: 8,
                            padding: 18,
                            font: {family: colorset.font, size: 12, weight: '500'}
                        }
                    },
                    tooltip: {
                        enabled: true,
                        backgroundColor: colorset.tooltipBg,
                        titleColor: colorset.text,
                        bodyColor: colorset.text,
                        borderColor: colorset.tooltipBorder,
                        borderWidth: 1,
                        cornerRadius: 10,
                        padding: {top: 10, bottom: 10, left: 12, right: 14},
                        boxPadding: 6,
                        titleMarginBottom: 6,
                        caretSize: 6,
                        caretPadding: 8,
                        usePointStyle: true,
                        titleFont: {family: colorset.font, size: 12, weight: '600'},
                        bodyFont: {family: colorset.font, size: 12, weight: '500'},
                        callbacks: {
                            label: function(context) {
                                var label = context.dataset.label || context.label || '';
                                var value = context.parsed && typeof context.parsed.y === 'number'
                                    ? context.parsed.y : context.raw;
                                return (label ? label + ': ' : '') + formatValue(value, suffix);
                            }
                        }
                    }
                },
                scales: type === 'doughnut' || type === 'pie' ? {} : {
                    x: {
                        border: {display: false},
                        ticks: {
                            color: colorset.muted,
                            padding: 8,
                            maxRotation: 0,
                            autoSkip: true,
                            autoSkipPadding: 8,
                            font: {family: colorset.font, size: 11}
                        },
                        grid: {display: false}
                    },
                    y: {
                        beginAtZero: true,
                        suggestedMax: isPercent ? 100 : undefined,
                        grace: isPercent ? 0 : '12%',
                        border: {display: false, dash: [4, 4]},
                        ticks: {
                            color: colorset.muted,
                            padding: 10,
                            precision: isPercent ? undefined : 0,
                            font: {family: colorset.font, size: 11.5},
                            callback: function(value) {
                                return formatValue(value, suffix);
                            }
                        },
                        grid: {
                            color: colorset.grid,
                            tickLength: 0
                        }
                    }
                }
            }
        };

        if (requested === 'pie') {
            result.options.plugins.legend.labels.generateLabels = function(chart) {
                var data = chart.data;
                if (!data.labels.length || !data.datasets.length) {
                    return [];
                }
                var ds = data.datasets[0];
                return data.labels.map(function(label, i) {
                    var val = ds.data[i];
                    var hidden = chart.getDataVisibility ? !chart.getDataVisibility(i) : false;
                    return {
                        text: label + ' (' + formatValue(val, suffix) + ')',
                        fillStyle: sliceColors[i % sliceColors.length],
                        strokeStyle: 'transparent',
                        fontColor: colorset.text,
                        hidden: hidden,
                        index: i,
                        pointStyle: 'circle'
                    };
                });
            };
        }

        if (requested === 'radialBar') {
            var values = series.length === 1 ? series[0].data : series.map(function(item) {
                return item.data[0];
            });
            var ringCount = values.length;
            result.options.cutout = ringCount === 1 ? '76%' : (ringCount <= 3 ? '52%' : '40%');
            result.options.rotation = 0;
            result.options.circumference = 360;
            result.data.labels = ['', ''];
            result.data.datasets = values.map(function(rawValue, i) {
                var value = Math.max(0, Math.min(100, Number(rawValue) || 0));
                var ringColor = colors[i % colors.length];
                return {
                    label: labels[i] || series[0].name,
                    data: [value, Math.max(0, 100 - value)],
                    backgroundColor: radialFill(ringColor, false),
                    hoverBackgroundColor: radialFill(ringColor, true),
                    borderWidth: 0,
                    borderColor: 'transparent',
                    borderRadius: function(ctx) {
                        return ctx.dataIndex === 0 && value < 99.5 ? 999 : 0;
                    },
                    weight: 1
                };
            });
            result.options.plugins.legend.display = ringCount > 1;
            if (ringCount > 1) {
                result.options.plugins.legend.labels.generateLabels = function(chart) {
                    return chart.data.datasets.map(function(ds, idx) {
                        var val = ds.data[0];
                        return {
                            text: (ds.label || '') + ' (' + formatValue(val, '%') + ')',
                            fillStyle: colors[idx % colors.length],
                            strokeStyle: 'transparent',
                            fontColor: colorset.text,
                            hidden: !chart.isDatasetVisible(idx),
                            datasetIndex: idx,
                            pointStyle: 'circle'
                        };
                    });
                };
            }
            result.options.plugins.tooltip.filter = function(context) {
                return context.dataIndex === 0;
            };
            result.options.plugins.tooltip.callbacks = {
                title: function(items) {
                    return items.length ? items[0].dataset.label : '';
                },
                label: function(context) {
                    return formatValue(context.raw, '%');
                }
            };
        }
        return result;
    };

    var createExportButton = function(canvas, container, titleText, downloadLabel) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chart-export-btn';
        btn.setAttribute('aria-label', downloadLabel);
        btn.setAttribute('title', downloadLabel);

        var svgNs = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(svgNs, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');

        var path = document.createElementNS(svgNs, 'path');
        path.setAttribute('d', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4');
        var polyline = document.createElementNS(svgNs, 'polyline');
        polyline.setAttribute('points', '7 10 12 15 17 10');
        var line = document.createElementNS(svgNs, 'line');
        line.setAttribute('x1', '12');
        line.setAttribute('y1', '15');
        line.setAttribute('x2', '12');
        line.setAttribute('y2', '3');

        svg.appendChild(path);
        svg.appendChild(polyline);
        svg.appendChild(line);
        btn.appendChild(svg);

        btn.addEventListener('click', function() {
            if (!canvas.width || !canvas.height) {
                return;
            }
            var colorset = theme(container);
            var pad = 24;
            var out = document.createElement('canvas');
            out.width = canvas.width + pad * 2;
            out.height = canvas.height + pad * 2;
            var outCtx = out.getContext('2d');
            outCtx.fillStyle = colorset.surface;
            outCtx.fillRect(0, 0, out.width, out.height);
            outCtx.drawImage(canvas, pad, pad);

            var filename = (titleText || 'performance-chart')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'performance-chart';
            var link = document.createElement('a');
            link.download = filename + '.png';
            link.href = out.toDataURL('image/png');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        });

        return btn;
    };

    var render = function(container, options, id) {
        destroy(id);
        container.replaceChildren();
        renderCallout(container, options, id);
        var labels = getLabels(options);
        var series = getSeries(options);
        if (!series.length || !series.some(function(item) {
            return item.data.length;
        })) {
            var empty = document.createElement('p');
            empty.className = 'chart-no-data';
            empty.textContent = options.no_data_text || 'No data available';
            container.appendChild(empty);
            return;
        }
        var titleText = options.title && options.title.text ? options.title.text : '';
        var header = document.createElement('div');
        header.className = 'chart-header';
        var title = document.createElement('h4');
        title.className = 'chart-title';
        title.textContent = titleText;
        title.hidden = !titleText;
        header.appendChild(title);

        var toolbar = document.createElement('div');
        toolbar.className = 'chart-toolbar';
        header.appendChild(toolbar);
        container.appendChild(header);

        var stage = document.createElement('div');
        stage.className = 'performance-graph-stage';
        var canvas = document.createElement('canvas');
        canvas.className = 'performance-graph-canvas';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', options.chart_aria_label || 'Performance chart');
        stage.appendChild(canvas);
        container.appendChild(stage);

        toolbar.appendChild(createExportButton(
            canvas,
            container,
            titleText,
            options.download_label || 'Download chart as PNG'
        ));

        instances[id] = new Chart(canvas.getContext('2d'), config(container, options, labels, series));
        renderTable(container, labels, series, options, getSuffix(options, series));
    };

    var loading = function(id, value) {
        var loader = document.getElementById(id + '-loading');
        var container = document.getElementById(id);
        if (loader) {
            loader.hidden = !value;
        }
        if (container) {
            container.setAttribute('aria-busy', value ? 'true' : 'false');
        }
    };

    var showError = function(id, value) {
        var error = document.getElementById(id + '-error');
        if (error) {
            error.hidden = !value;
        }
    };

    var replaceStudents = function(select, students) {
        var current = select.value;
        select.replaceChildren();
        students.forEach(function(student) {
            var option = document.createElement('option');
            option.value = student.id;
            option.textContent = student.name;
            option.selected = String(student.id) === String(current);
            select.appendChild(option);
        });
        return Array.from(select.options).some(function(option) {
            return option.selected;
        });
    };

    var init = function(id, initialOptions) {
        var container = document.getElementById(id);
        if (!container) {
            return;
        }
        var options = typeof initialOptions === 'string' ? JSON.parse(initialOptions) : initialOptions;
        render(container, options || {}, id);
        var card = container.closest('.block-performance-graphs-card');
        var filters = card ? card.querySelector('.chart-filters') : null;
        var course = document.getElementById(id + '-course-select');
        var student = document.getElementById(id + '-student-select');
        if (!filters) {
            return;
        }
        var update = function() {
            loading(id, true);
            showError(id, false);
            var data = new URLSearchParams({
                sesskey: M.cfg.sesskey,
                blockid: filters.dataset.blockid,
                courseid: course ? course.value : filters.dataset.courseid,
                studentid: student ? student.value : 0
            });
            fetch(M.cfg.wwwroot + '/blocks/performance_graphs/ajax.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'},
                body: data.toString()
            }).then(function(response) {
                if (!response.ok) {
                    throw new Error('HTTP ' + response.status);
                }
                return response.json();
            }).then(function(response) {
                if (response.error) {
                    throw new Error(response.message || 'Unable to load chart data');
                }
                if (response._students && student) {
                    if (!replaceStudents(student, response._students) && student.options.length) {
                        student.selectedIndex = 0;
                    }
                }
                render(container, response, id);
                loading(id, false);
            }).catch(function(error) {
                loading(id, false);
                showError(id, true);
                Notification.exception(error);
            });
        };
        if (course) {
            course.addEventListener('change', update);
        }
        if (student) {
            student.addEventListener('change', update);
        }
    };
    return {init: init};
});
