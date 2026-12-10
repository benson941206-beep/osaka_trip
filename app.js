function formatDateLabel(dateString) {
    const date = new Date(dateString + "T00:00:00");
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const weekday = ["日", "一", "二", "三", "四", "五", "六"][date.getDay()];
    return `${month}月${day}日（週${weekday}）`;
}

function formatAccommodationDate(dateTime) {
    const [date, time] = dateTime.split('T');
    const [, month, day] = date.split('-');
    return `${Number(month)}/${Number(day)} ${time}`;
}

async function loadTripData() {
    const response = await fetch('./kansai-trip-import.json');
    if (!response.ok) {
        throw new Error(`載入行程資料失敗：HTTP ${response.status}`);
    }

    const tripData = await response.json();
    const hasValidDays = Array.isArray(tripData?.days) && tripData.days.length > 0 &&
        tripData.days.every(day =>
            day && typeof day.date === 'string' &&
            typeof day.label === 'string' &&
            typeof day.coverImage === 'string' &&
            Array.isArray(day.activities) &&
            day.activities.every(activity =>
                activity && typeof activity.time === 'string' &&
                typeof activity.title === 'string'
            )
        );
    const hasValidFlights = Array.isArray(tripData?.flights) &&
        ['outbound', 'return'].every(type =>
            tripData.flights.some(flight => flight && flight.type === type)
        );
    const hasValidAccommodations = Array.isArray(tripData?.accommodations) &&
        tripData.accommodations.every(accommodation =>
            accommodation && typeof accommodation.checkIn === 'string' &&
            typeof accommodation.checkOut === 'string'
        );

    if (!hasValidDays || !hasValidFlights || !hasValidAccommodations) {
        throw new Error('行程資料格式無效，請檢查 JSON 的 days、flights 與 accommodations。');
    }

    return tripData;
}

function createInfoCard(type, title, subtitle, details, linkLabel, linkUrl) {
    const card = document.createElement('div');
    card.className = `day-info-card ${type}`;

    const detailMarkup = details.map(detail => `
        <div class="info-item">
            <span class="info-label">${detail.label}</span>
            <span class="info-value">${detail.value}</span>
        </div>
    `).join('');

    const mapButtonMarkup = linkUrl ? `
        <a class="map-button" href="${linkUrl}" target="_blank" rel="noreferrer">${linkLabel}</a>
    ` : '';

    card.innerHTML = `
        <div class="info-header">
            <div>
                <div class="info-title">${title}</div>
                <div class="info-subtitle">${subtitle}</div>
            </div>
            ${mapButtonMarkup}
        </div>
        <div class="info-list">
            ${detailMarkup}
        </div>
    `;

    return card;
}

function createFlightTicketCard({ title, fromCity, toCity, fromAirport, toAirport, fromTerminal, toTerminal, departTime, arriveTime, airline, flightNo, cabin, baggage }) {
    const card = document.createElement('div');
    card.className = 'flight-ticket';

    card.innerHTML = `
        <div class="flight-header">
            <span>${title}</span>
            <span class="flight-arrow">›</span>
        </div>
        <div class="flight-body">
            <div class="flight-route">
                <div class="route-block">
                    <div class="route-label">出發地</div>
                    <div class="route-city">${fromCity}</div>
                    <div class="route-airport">${fromAirport}</div>
                    <div class="route-terminal">${fromTerminal}</div>
                    <div class="route-time">${departTime}</div>
                </div>

                <div class="route-arrow-sign">→</div>

                <div class="route-block">
                    <div class="route-label">抵達地</div>
                    <div class="route-city">${toCity}</div>
                    <div class="route-airport">${toAirport}</div>
                    <div class="route-terminal">${toTerminal}</div>
                    <div class="route-time">${arriveTime}</div>
                </div>
            </div>

            <div class="flight-meta">
                <div class="meta-item">
                    <span class="meta-dot"></span>
                    <span>航空</span>
                    <strong>${airline}</strong>
                </div>
                <div class="meta-item">
                    <span class="meta-dot"></span>
                    <span>航班</span>
                    <strong>${flightNo}</strong>
                </div>
                <div class="meta-item">
                    <span class="meta-dot"></span>
                    <span>座位</span>
                    <strong>${cabin}</strong>
                </div>
                <div class="meta-item">
                    <span class="meta-dot"></span>
                    <span>行李</span>
                    <strong>${baggage}</strong>
                </div>
            </div>

            <div class="airplane-mark">✈</div>
        </div>
    `;

    return card;
}

function createStayTicketCard({ title, city, hotel, address, roomType, checkIn, checkOut, mapUrl }) {
    const card = document.createElement('div');
    card.className = 'stay-ticket';

    card.innerHTML = `
        <div class="flight-header stay-header">
            <span>${title}</span>
            <a class="map-button" href="${mapUrl}" target="_blank" rel="noreferrer">地圖</a>
        </div>
        <div class="stay-body">
            <div class="stay-city">${city}</div>
            <div class="stay-info-box">
                <div class="stay-name">${hotel}</div>
                <div class="stay-address">${address}</div>
            </div>
            <div class="stay-detail-row">
                <div class="stay-detail-item">
                    <span class="detail-label">房型</span>
                    <span class="detail-value">${roomType}</span>
                </div>
                <div class="stay-detail-item">
                    <span class="detail-label">入住</span>
                    <span class="detail-value">${checkIn}</span>
                </div>
                <div class="stay-detail-item">
                    <span class="detail-label">退房</span>
                    <span class="detail-value">${checkOut}</span>
                </div>
            </div>
        </div>
    `;

    return card;
}

class ItineraryController {
    constructor(tripData) {
        this.tripData = tripData;
    }

    render() {
        const container = document.getElementById('itinerary-list');
        container.innerHTML = '';

        const header = document.querySelector('.app-header');
        const stickyHeaderHeight = header && getComputedStyle(header).position === 'sticky'
            ? header.getBoundingClientRect().height
            : 0;
        const collapseTimers = new WeakMap();
        const visibleItemsByDay = new WeakMap();
        const intersectionRatiosByItem = new WeakMap();
        const intersectionRatiosByCard = new WeakMap();
        const revealObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
            const affectedDays = new Set();
            entries.forEach(entry => {
                const card = entry.target;
                const visibleRatio = entry.isIntersecting ? entry.intersectionRatio : 0;
                if (card.classList.contains('itinerary-card')) {
                    intersectionRatiosByItem.set(card, visibleRatio);
                    const dayCard = card.closest('.date-group');
                    const visibleItems = dayCard && visibleItemsByDay.get(dayCard);
                    if (visibleItems) {
                        if (visibleRatio > 0) {
                            visibleItems.add(card);
                        } else {
                            visibleItems.delete(card);
                        }
                        affectedDays.add(dayCard);
                    }
                    return;
                }

                intersectionRatiosByCard.set(card, visibleRatio);
                if (card.classList.contains('date-group')) {
                    affectedDays.add(card);
                    return;
                }

                card.style.setProperty('--scroll-opacity', String(visibleRatio));
                card.classList.toggle('is-visible', visibleRatio > 0);
            });

            affectedDays.forEach(dayCard => {
                const groupRatio = intersectionRatiosByCard.get(dayCard) || 0;
                const visibleItems = visibleItemsByDay.get(dayCard);
                const hasVisibleItem = visibleItems?.size > 0;
                const isOnScreen = groupRatio > 0 || hasVisibleItem;
                let visibleRatio = groupRatio;
                if (dayCard.classList.contains('open') && visibleItems?.size > 1) {
                    visibleRatio = 1;
                } else if (dayCard.classList.contains('open') && visibleItems?.size === 1) {
                    visibleRatio = intersectionRatiosByItem.get(visibleItems.values().next().value) || 0;
                }
                dayCard.style.setProperty('--scroll-opacity', String(visibleRatio));
                dayCard.classList.toggle('is-visible', isOnScreen);

                const pendingCollapse = collapseTimers.get(dayCard);
                if (isOnScreen && pendingCollapse !== undefined) {
                    clearTimeout(pendingCollapse);
                    collapseTimers.delete(dayCard);
                } else if (!isOnScreen && dayCard.classList.contains('open') && pendingCollapse === undefined) {
                    collapseTimers.set(dayCard, window.setTimeout(() => {
                        if (!dayCard.classList.contains('open') || dayCard.classList.contains('is-visible')) {
                            collapseTimers.delete(dayCard);
                            return;
                        }

                        dayCard.classList.remove('open');
                        dayCard.querySelector('.date-header').setAttribute('aria-expanded', 'false');
                        dayCard.querySelector('.day-events').style.maxHeight = '0px';
                        const indicator = dayCard.querySelector('.expand-indicator');
                        if (indicator) {
                            indicator.textContent = '展開';
                        }
                        stopObservingDayItems(dayCard);
                        collapseTimers.delete(dayCard);
                    }, 220));
                }
            });
        }, {
            threshold: Array.from({ length: 101 }, (_, index) => index / 100),
            rootMargin: `-${stickyHeaderHeight}px 0px 0px 0px`
        });
        const observeDayItems = dayCard => {
            const visibleItems = new Set();
            visibleItemsByDay.set(dayCard, visibleItems);
            dayCard.querySelectorAll('.itinerary-card').forEach(item => {
                const bounds = item.getBoundingClientRect();
                if (bounds.bottom > stickyHeaderHeight && bounds.top < window.innerHeight) {
                    visibleItems.add(item);
                }
                if (revealObserver) {
                    revealObserver.observe(item);
                }
            });
        };
        const stopObservingDayItems = dayCard => {
            if (revealObserver) {
                dayCard.querySelectorAll('.itinerary-card').forEach(item => revealObserver.unobserve(item));
            }
            visibleItemsByDay.delete(dayCard);
        };
        const observeOnScreen = card => {
            if (revealObserver) {
                card.classList.add('scroll-reveal');
                revealObserver.observe(card);
            }
            return card;
        };

        const appendAccommodation = accommodation => {
            container.appendChild(observeOnScreen(createStayTicketCard({
                ...accommodation,
                checkIn: formatAccommodationDate(accommodation.checkIn),
                checkOut: formatAccommodationDate(accommodation.checkOut)
            })));
        };
        const outboundFlight = this.tripData.flights.find(flight => flight.type === 'outbound');
        const returnFlight = this.tripData.flights.find(flight => flight.type === 'return');

        container.appendChild(observeOnScreen(createFlightTicketCard(outboundFlight)));

        this.tripData.days.forEach((dayGroup, index) => {
            const dayCard = document.createElement('div');
            const isOpen = index === 0;
            dayCard.className = `date-group ${isOpen ? 'open' : ''}`;

            observeOnScreen(dayCard);

            const dayImage = dayGroup.coverImage || '';
            const dayAccommodations = this.tripData.accommodations.filter(accommodation =>
                accommodation.checkIn.startsWith(`${dayGroup.date}T`)
            );

            if (dayImage) {
                dayCard.classList.add('photo-date-card');
            }

            dayCard.innerHTML = `
                <button class="date-header" type="button" data-day-image="${dayImage}" aria-expanded="${isOpen}" aria-controls="day-events-${index}">
                    <span class="day-meta">
                        <span class="date-text">${formatDateLabel(dayGroup.date)}</span>
                        <span class="day-index">${dayGroup.label}</span>
                    </span>
                    <span class="expand-indicator">${isOpen ? '收起' : '展開'}</span>
                </button>
                <div class="day-events" id="day-events-${index}">
                    ${dayGroup.activities.map(item => `
                        <div class="itinerary-card">
                            <div class="itinerary-card-heading">
                                <div class="itinerary-card-main">
                                    <div class="time-badge">${item.time}</div>
                                    <h3 class="activity-title">${item.title}</h3>
                                </div>
                                ${item.mapUrl ? `<a class="map-button itinerary-map-button" href="${item.mapUrl}" target="_blank" rel="noopener noreferrer" aria-label="在 Google 地圖開啟：${item.title}">地圖</a>` : ''}
                            </div>
                            <p class="activity-note">${item.note}</p>
                        </div>
                    `).join('')}
                </div>
            `;

            const header = dayCard.querySelector('.date-header');
            if (dayImage) {
                header.style.backgroundImage = `linear-gradient(rgba(17,30,44,0.18), rgba(17,30,44,0.25)), url('${dayImage}')`;
                header.style.backgroundSize = 'cover';
                header.style.backgroundRepeat = 'no-repeat';
                header.style.color = '#ffffff';

                if (index === 4 || index === 5) {
                    header.style.backgroundPosition = 'center 70%';
                } else {
                    header.style.backgroundPosition = 'center';
                }

                const dateText = dayCard.querySelector('.date-text');
                const dayIndex = dayCard.querySelector('.day-index');
                if (dateText) dateText.style.color = '#ffffff';
                if (dayIndex) dayIndex.style.color = '#ffffff';
            }

            const dayEvents = dayCard.querySelector('.day-events');

            header.addEventListener('click', () => {
                const isExpanded = dayCard.classList.toggle('open');
                const pendingCollapse = collapseTimers.get(dayCard);
                if (pendingCollapse !== undefined) {
                    clearTimeout(pendingCollapse);
                    collapseTimers.delete(dayCard);
                }
                header.setAttribute('aria-expanded', String(isExpanded));
                dayEvents.style.maxHeight = isExpanded ? `${dayEvents.scrollHeight}px` : '0px';
                if (isExpanded) {
                    observeDayItems(dayCard);
                    dayCard.style.setProperty('--scroll-opacity', '1');
                } else {
                    stopObservingDayItems(dayCard);
                    dayCard.style.setProperty('--scroll-opacity', String(intersectionRatiosByCard.get(dayCard) || 0));
                }
                const indicator = dayCard.querySelector('.expand-indicator');
                if (indicator) {
                    indicator.textContent = isExpanded ? '收起' : '展開';
                }
            });

            if (index === 0) {
                dayAccommodations.forEach(appendAccommodation);
            }

            container.appendChild(dayCard);
            dayEvents.style.maxHeight = isOpen ? `${dayEvents.scrollHeight}px` : '0px';
            if (isOpen) {
                observeDayItems(dayCard);
                dayCard.style.setProperty('--scroll-opacity', '1');
            }

            if (index > 0) {
                dayAccommodations.forEach(appendAccommodation);
            }
        });

        container.appendChild(observeOnScreen(createFlightTicketCard(returnFlight)));
    }
}

class PageNavigationController {
    init() {
        const tabs = document.querySelectorAll('.page-tab');
        const pageSubtitle = document.querySelector('.subtitle');

        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const selectedPageId = tab.dataset.page;

                document.querySelectorAll('.page-panel').forEach(page => {
                    page.hidden = page.id !== selectedPageId;
                });

                tabs.forEach(pageTab => {
                    const isActive = pageTab === tab;
                    pageTab.classList.toggle('is-active', isActive);
                    if (isActive) {
                        pageTab.setAttribute('aria-current', 'page');
                    } else {
                        pageTab.removeAttribute('aria-current');
                    }
                });

                if (pageSubtitle) {
                    pageSubtitle.textContent = selectedPageId === 'food-page'
                        ? '大阪・京都美食推薦'
                        : selectedPageId === 'draw-page'
                            ? '從已勾選的推薦中抽一間'
                            : selectedPageId === 'expenses-page'
                                ? '旅遊支出與收入紀錄'
                                : '2027 冬季行程表';
                }

                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });
    }
}

class FoodSearchController {
    init() {
        const searchInput = document.getElementById('food-search-input');
        const status = document.getElementById('food-search-status');
        const regionTabs = Array.from(document.querySelectorAll('.food-region-tab'));

        if (!searchInput || !status) {
            return;
        }

        let selectedCity = 'all';
        const applyFilters = () => {
            const keyword = searchInput.value.trim().toLocaleLowerCase();
            const searchTerms = keyword.includes('螃蟹')
                ? [keyword, '蟹', 'かに', 'カニ', 'crab']
                : [keyword];
            let visibleCount = 0;
            const cards = Array.from(document.querySelectorAll('#food-page .food-card'));

            cards.forEach(card => {
                const city = card.dataset.city ||
                    getFoodCity(card.querySelector('.food-location')?.textContent, card.querySelector('h3')?.textContent);
                card.dataset.city = city;
                const cardText = `${card.textContent} ${card.dataset.search || ''}`.toLocaleLowerCase();
                const matchesCity = selectedCity === 'all' || city === selectedCity;
                const matchesSearch = searchTerms.some(term => cardText.includes(term));
                const matches = matchesCity && matchesSearch;
                card.hidden = !matches;
                if (matches) {
                    visibleCount += 1;
                }
            });

            status.textContent = keyword
                ? visibleCount
                    ? `找到 ${visibleCount} 間推薦`
                    : '找不到相關推薦，請試試其他關鍵字。'
                : '';
        };

        regionTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                selectedCity = tab.dataset.foodCity || 'all';
                regionTabs.forEach(regionTab => {
                    const isActive = regionTab === tab;
                    regionTab.classList.toggle('is-active', isActive);
                    regionTab.setAttribute('aria-pressed', String(isActive));
                });
                applyFilters();
            });
        });

        searchInput.addEventListener('input', applyFilters);
        window.refreshFoodRegions = applyFilters;
        applyFilters();
    }
}

function getFoodCity(location, name = '') {
    const text = `${location || ''} ${name}`.toLocaleLowerCase();
    if (text.includes('大阪') || text.includes('osaka')) return 'osaka';
    if (text.includes('京都') || text.includes('kyoto')) return 'kyoto';
    if (text.includes('奈良') || text.includes('nara')) return 'nara';
    return '';
}

class FoodPickerController {
    init() {
        const selectedCount = document.getElementById('draw-selection-count');
        const selectedList = document.getElementById('draw-selected-list');
        const drawButton = document.getElementById('draw-food-button');
        const clearButton = document.getElementById('clear-food-selection');
        const drawStatus = document.getElementById('draw-status');
        const drawResult = document.getElementById('draw-result');

        if (!selectedCount || !selectedList || !drawButton || !clearButton || !drawStatus || !drawResult) {
            return;
        }

        const getCards = () => Array.from(document.querySelectorAll('#food-page .food-card'));
        const getSelectedCards = () => getCards()
            .filter(card => card.querySelector('.food-select input')?.checked);
        const updateSelection = () => {
            const selectedCards = getSelectedCards();
            selectedCount.textContent = `目前選取 ${selectedCards.length} 間`;
            drawButton.disabled = selectedCards.length === 0;
            clearButton.disabled = selectedCards.length === 0;
            selectedList.replaceChildren(...selectedCards.map(card => {
                const item = document.createElement('li');
                const title = card.querySelector('h3').textContent.trim();
                const location = card.querySelector('.food-location').textContent.trim();
                item.textContent = `${title}（${location}）`;
                return item;
            }));
            drawStatus.textContent = '';
            drawResult.replaceChildren();
        };

        const setupCardSelections = () => {
            getCards().forEach((card, index) => {
                if (card.querySelector('.food-select')) return;
                const label = document.createElement('label');
                label.className = 'food-select';
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.setAttribute('aria-label', `將「${card.querySelector('h3').textContent.trim()}」加入抽選`);
                checkbox.id = `food-choice-${index}`;
                checkbox.addEventListener('change', updateSelection);
                const labelText = document.createElement('span');
                labelText.textContent = '想吃';
                label.append(checkbox, labelText);
                card.append(label);
            });
        };
        setupCardSelections();
        window.refreshFoodSelections = () => {
            setupCardSelections();
            updateSelection();
        };

        drawButton.addEventListener('click', () => {
            const selectedCards = getSelectedCards();
            if (selectedCards.length === 0) {
                return;
            }

            const drawStage = document.getElementById('draw-stage');
            const drawRoller = document.getElementById('draw-roller');
            if (!drawStage || !drawRoller) {
                return;
            }

            const pickedCard = selectedCards[Math.floor(Math.random() * selectedCards.length)];
            const pickedTitle = pickedCard.querySelector('h3').textContent.trim();
            const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const steps = reduceMotion ? 4 : 18;

            drawButton.disabled = true;
            clearButton.disabled = true;
            drawResult.replaceChildren();
            drawStage.classList.remove('is-revealing');
            drawStage.classList.add('is-drawing');
            drawStatus.textContent = '抽選中……';

            let step = 0;
            const shuffle = () => {
                const candidate = selectedCards[Math.floor(Math.random() * selectedCards.length)];
                const title = candidate.querySelector('h3').textContent.trim();
                drawRoller.textContent = title;
                drawRoller.classList.remove('is-changing');
                void drawRoller.offsetWidth;
                drawRoller.classList.add('is-changing');
                step += 1;

                if (step < steps) {
                    const delay = reduceMotion ? 80 : Math.round(55 + (step / steps) * 115);
                    window.setTimeout(shuffle, delay);
                    return;
                }

                drawRoller.textContent = pickedTitle;
                window.setTimeout(() => {
                    const resultCard = pickedCard.cloneNode(true);
                    resultCard.hidden = false;
                    resultCard.querySelector('.food-select')?.remove();
                    resultCard.classList.add('draw-winner');
                    drawResult.replaceChildren(resultCard);

                    drawStage.classList.remove('is-drawing');
                    drawStage.classList.add('is-revealing');
                    drawStatus.textContent = '抽選結果出爐！祝你用餐愉快。';
                    drawButton.disabled = false;
                    clearButton.disabled = false;

                    if (!reduceMotion) {
                        drawStage.querySelectorAll('.draw-confetti').forEach(confetti => confetti.remove());
                        const colors = ['#DDEAF5', '#BFD7EA', '#91AEC1', '#FFFFFF', '#FFD166'];
                        for (let i = 0; i < 28; i += 1) {
                            const confetti = document.createElement('span');
                            confetti.className = 'draw-confetti';
                            confetti.style.setProperty('--confetti-x', `${-50 + Math.random() * 100}px`);
                            confetti.style.setProperty('--confetti-delay', `${Math.random() * 0.25}s`);
                            confetti.style.setProperty('--confetti-color', colors[i % colors.length]);
                            confetti.style.setProperty('--confetti-rotate', `${Math.random() * 360}deg`);
                            drawStage.append(confetti);
                        }
                    }
                }, reduceMotion ? 100 : 260);
            };

            shuffle();
        });

        clearButton.addEventListener('click', () => {
            getCards().forEach(card => {
                const checkbox = card.querySelector('.food-select input');
                if (checkbox) checkbox.checked = false;
            });
            updateSelection();
        });
    }
}

class ExpenseRepository {
    static getAll() {
        try {
            const expenses = JSON.parse(localStorage.getItem('osaka-trip-expenses') || '[]');
            return Array.isArray(expenses) ? expenses : [];
        } catch {
            return [];
        }
    }

    static saveAll(expenses) {
        localStorage.setItem('osaka-trip-expenses', JSON.stringify(expenses));
    }
}

function formatJapaneseYen(amount) {
    return `¥${Number(amount).toLocaleString('ja-JP')}`;
}

class ExpenseController {
    init() {
        const form = document.getElementById('expense-form');
        const typeInput = document.getElementById('expense-type');
        const amountInput = document.getElementById('expense-amount');
        const dateInput = document.getElementById('expense-date');
        const categoryInput = document.getElementById('expense-category');
        const noteInput = document.getElementById('expense-note');
        const status = document.getElementById('expense-status');
        const list = document.getElementById('expense-list');
        const clearButton = document.getElementById('clear-expenses-button');
        const incomeOutput = document.getElementById('expense-income');
        const expenseOutput = document.getElementById('expense-expense');
        const balanceOutput = document.getElementById('expense-balance');

        if (!form || !typeInput || !amountInput || !dateInput || !categoryInput ||
            !noteInput || !status || !list || !clearButton ||
            !incomeOutput || !expenseOutput || !balanceOutput) {
            return;
        }

        const today = new Date();
        const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10);
        dateInput.value = localDate;

        const renderExpenses = () => {
            const expenses = ExpenseRepository.getAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            let income = 0;
            let expense = 0;

            expenses.forEach(item => {
                if (item.type === 'income') income += Number(item.amount);
                else expense += Number(item.amount);
            });

            incomeOutput.textContent = formatJapaneseYen(income);
            expenseOutput.textContent = formatJapaneseYen(expense);
            balanceOutput.textContent = formatJapaneseYen(income - expense);
            clearButton.disabled = expenses.length === 0;

            list.replaceChildren(...expenses.map(item => {
                const row = document.createElement('li');
                row.className = `expense-item is-${item.type}`;

                const main = document.createElement('div');
                main.className = 'expense-item-main';

                const category = document.createElement('strong');
                category.textContent = item.category;

                const meta = document.createElement('span');
                meta.textContent = `${item.date}${item.note ? ` · ${item.note}` : ''}`;

                main.append(category, meta);

                const amount = document.createElement('strong');
                amount.className = 'expense-item-amount';
                amount.textContent = `${item.type === 'income' ? '+' : '-'}${formatJapaneseYen(item.amount)}`;

                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'expense-remove';
                remove.setAttribute('aria-label', `刪除${item.category}紀錄`);
                remove.textContent = '刪除';
                remove.addEventListener('click', () => {
                    ExpenseRepository.saveAll(ExpenseRepository.getAll().filter(record => record.id !== item.id));
                    renderExpenses();
                    status.textContent = '已刪除一筆紀錄。';
                });

                row.append(main, amount, remove);
                return row;
            }));
        };

        form.addEventListener('submit', event => {
            event.preventDefault();
            const amount = Number(amountInput.value);
            if (!Number.isFinite(amount) || amount <= 0) {
                status.textContent = '請輸入大於 0 的金額。';
                amountInput.focus();
                return;
            }

            const expenses = ExpenseRepository.getAll();
            expenses.push({
                id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
                type: typeInput.value,
                amount: Math.round(amount),
                date: dateInput.value,
                category: categoryInput.value,
                note: noteInput.value.trim(),
                createdAt: new Date().toISOString()
            });
            ExpenseRepository.saveAll(expenses);

            amountInput.value = '';
            noteInput.value = '';
            status.textContent = '紀錄已儲存在這支手機。';
            renderExpenses();
            amountInput.focus();
        });

        clearButton.addEventListener('click', () => {
            if (!window.confirm('確定要清除全部旅遊記帳紀錄嗎？')) return;
            ExpenseRepository.saveAll([]);
            renderExpenses();
            status.textContent = '已清除全部紀錄。';
        });

        renderExpenses();
    }
}

class ShoppingListRepository {
    static getAll() {
        const stored = localStorage.getItem('osaka-trip-shopping-list');
        if (!stored) return [];

        const items = JSON.parse(stored);
        if (!Array.isArray(items) || items.some(item =>
            !item || typeof item.id !== 'string' ||
            typeof item.text !== 'string' ||
            typeof item.completed !== 'boolean' ||
            (item.note !== undefined && typeof item.note !== 'string') ||
            (item.photo !== undefined &&
                (typeof item.photo !== 'string' || !item.photo.startsWith('data:image/')))
        )) {
            throw new Error('購物清單資料格式無效');
        }
        return items;
    }

    static saveAll(items) {
        localStorage.setItem('osaka-trip-shopping-list', JSON.stringify(items));
    }
}

function compressShoppingPhoto(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error || new Error('無法讀取照片檔案。'));
        reader.onload = () => {
            if (typeof reader.result !== 'string') {
                reject(new Error('照片檔案格式無法讀取。'));
                return;
            }

            const image = new Image();
            image.onerror = () => reject(new Error('無法解析這張照片。'));
            image.onload = () => {
                try {
                    const maxDimension = 1280;
                    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

                    const context = canvas.getContext('2d');
                    if (!context) {
                        reject(new Error('無法處理照片，請換一張照片再試。'));
                        return;
                    }

                    context.drawImage(image, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                } catch (error) {
                    reject(error);
                }
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

class ShoppingListController {
    init() {
        const toggle = document.getElementById('shopping-list-toggle');
        const count = document.getElementById('shopping-list-count');
        const overlay = document.getElementById('shopping-list-overlay');
        const dialog = overlay?.querySelector('.shopping-list-dialog');
        const closeButton = document.getElementById('shopping-list-close');
        const form = document.getElementById('shopping-list-form');
        const input = document.getElementById('shopping-list-input');
        const noteInput = document.getElementById('shopping-list-note');
        const photoInput = document.getElementById('shopping-list-photo-input');
        const list = document.getElementById('shopping-list-items');
        const summary = document.getElementById('shopping-list-summary');
        const message = document.getElementById('shopping-list-message');
        const clearCompletedButton = document.getElementById('shopping-list-clear-completed');
        const photoOverlay = document.getElementById('shopping-list-photo-overlay');
        const photoDialog = photoOverlay?.querySelector('.shopping-list-photo-dialog');
        const photoTitle = document.getElementById('shopping-list-photo-title');
        const photoImage = document.getElementById('shopping-list-photo-image');
        const photoCloseButton = document.getElementById('shopping-list-photo-close');

        if (!toggle || !count || !overlay || !dialog || !closeButton || !form || !input || !noteInput ||
            !photoInput ||
            !list || !summary || !message || !clearCompletedButton || !photoOverlay || !photoDialog ||
            !photoTitle || !photoImage || !photoCloseButton) {
            return;
        }

        let pendingPhotoItemId = null;
        let activePhotoButton = null;

        const readItems = () => {
            try {
                return ShoppingListRepository.getAll();
            } catch (error) {
                console.error('讀取購物清單失敗：', error);
                message.textContent = '讀取購物清單失敗，請重新整理後再試。';
                return null;
            }
        };

        const render = () => {
            const items = readItems();
            if (!items) {
                list.replaceChildren();
                count.textContent = '!';
                summary.textContent = '購物清單無法載入';
                clearCompletedButton.disabled = true;
                return;
            }

            const completedCount = items.filter(item => item.completed).length;
            const remainingCount = items.length - completedCount;
            count.textContent = String(remainingCount);
            toggle.setAttribute('aria-label', `開啟購物清單，尚有 ${remainingCount} 項未完成`);
            summary.textContent = items.length
                ? `共 ${items.length} 項，已完成 ${completedCount} 項`
                : '尚無項目';
            clearCompletedButton.disabled = completedCount === 0;

            list.replaceChildren(...items.map(item => {
                const row = document.createElement('li');
                row.className = `shopping-list-item${item.completed ? ' is-complete' : ''}${item.photo ? ' has-photo' : ''}`;

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = item.completed;
                checkbox.id = `shopping-item-${item.id}`;
                checkbox.dataset.itemId = item.id;
                checkbox.setAttribute('aria-label', `標記「${item.text}」${item.completed ? '未完成' : '完成'}`);

                const content = document.createElement('div');
                content.className = 'shopping-list-item-content';

                const label = document.createElement('label');
                label.htmlFor = checkbox.id;
                label.textContent = item.text;
                content.append(label);

                if (item.note) {
                    const note = document.createElement('p');
                    note.className = 'shopping-list-item-note';
                    note.textContent = `備註：${item.note}`;
                    content.append(note);
                }

                const removeButton = document.createElement('button');
                removeButton.type = 'button';
                removeButton.className = 'shopping-list-remove';
                removeButton.dataset.itemId = item.id;
                removeButton.setAttribute('aria-label', `刪除「${item.text}」`);
                removeButton.textContent = '刪除';

                const photoButton = document.createElement('button');
                photoButton.type = 'button';
                photoButton.className = item.photo ? 'shopping-list-photo-view' : 'shopping-list-photo-add';
                photoButton.dataset.itemId = item.id;
                photoButton.dataset.photoAction = item.photo ? 'view' : 'add';
                photoButton.setAttribute('aria-label', `${item.photo ? '查看' : '加入'}「${item.text}」的照片`);
                photoButton.textContent = item.photo ? '看照片' : '加照片';
                row.append(checkbox, content, photoButton, removeButton);
                return row;
            }));
        };

        const save = items => {
            try {
                ShoppingListRepository.saveAll(items);
                message.textContent = '購物清單已儲存在這支裝置。';
                render();
                return true;
            } catch (error) {
                console.error('儲存購物清單失敗：', error);
                message.textContent = '儲存失敗，請確認裝置儲存空間後再試。';
                return false;
            }
        };

        const close = () => {
            overlay.hidden = true;
            toggle.focus();
        };
        const closePhoto = () => {
            photoOverlay.hidden = true;
            photoImage.removeAttribute('src');
            if (activePhotoButton?.isConnected) activePhotoButton.focus();
            activePhotoButton = null;
        };
        const openPhoto = (item, button) => {
            photoTitle.textContent = item.text;
            photoImage.src = item.photo;
            photoImage.alt = `${item.text}的照片`;
            activePhotoButton = button;
            photoOverlay.hidden = false;
            photoCloseButton.focus();
        };

        toggle.addEventListener('click', () => {
            overlay.hidden = false;
            message.textContent = '';
            render();
            input.focus();
        });

        closeButton.addEventListener('click', close);
        overlay.addEventListener('click', event => {
            if (event.target === overlay) close();
        });
        photoCloseButton.addEventListener('click', closePhoto);
        photoOverlay.addEventListener('click', event => {
            if (event.target === photoOverlay) closePhoto();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                if (!photoOverlay.hidden) {
                    closePhoto();
                } else if (!overlay.hidden) {
                    close();
                }
                return;
            }
            if (event.key !== 'Tab') return;

            if (!photoOverlay.hidden) {
                const photoFocusableElements = photoDialog.querySelectorAll('button:not(:disabled)');
                const firstPhotoElement = photoFocusableElements[0];
                const lastPhotoElement = photoFocusableElements[photoFocusableElements.length - 1];
                if (event.shiftKey && document.activeElement === firstPhotoElement) {
                    event.preventDefault();
                    lastPhotoElement.focus();
                } else if (!event.shiftKey && document.activeElement === lastPhotoElement) {
                    event.preventDefault();
                    firstPhotoElement.focus();
                }
                return;
            }
            if (overlay.hidden) return;

            const focusableElements = dialog.querySelectorAll('button:not(:disabled), input:not(:disabled):not([hidden]), textarea:not(:disabled)');
            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];
            if (event.shiftKey && document.activeElement === firstElement) {
                event.preventDefault();
                lastElement.focus();
            } else if (!event.shiftKey && document.activeElement === lastElement) {
                event.preventDefault();
                firstElement.focus();
            }
        });

        photoInput.addEventListener('change', async () => {
            const file = photoInput.files?.[0];
            const itemId = pendingPhotoItemId;
            pendingPhotoItemId = null;
            if (!file || !itemId) return;
            if (!file.type.startsWith('image/')) {
                message.textContent = '請選擇圖片檔案。';
                photoInput.value = '';
                return;
            }
            if (file.size > 10 * 1024 * 1024) {
                message.textContent = '照片大小不能超過 10 MB。';
                photoInput.value = '';
                return;
            }

            try {
                const photo = await compressShoppingPhoto(file);
                const storedItems = readItems();
                if (!storedItems) return;
                if (!storedItems.some(item => item.id === itemId)) {
                    message.textContent = '找不到要加入照片的購物項目，請重新整理後再試。';
                    return;
                }
                const items = storedItems.map(item =>
                    item.id === itemId ? { ...item, photo } : item
                );
                if (save(items)) message.textContent = '照片已加入購物項目。';
            } catch (error) {
                console.error('匯入購物清單照片失敗：', error);
                message.textContent = error instanceof Error ? error.message : '照片匯入失敗，請換一張照片再試。';
            } finally {
                photoInput.value = '';
            }
        });

        form.addEventListener('submit', event => {
            event.preventDefault();
            const text = input.value.trim();
            if (!text) {
                message.textContent = '請先輸入購物項目。';
                input.focus();
                return;
            }

            const items = readItems();
            if (!items) return;
            items.push({
                id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
                text,
                note: noteInput.value.trim(),
                completed: false
            });
            if (save(items)) {
                input.value = '';
                noteInput.value = '';
                input.focus();
            }
        });

        list.addEventListener('change', event => {
            if (!(event.target instanceof HTMLInputElement) || !event.target.dataset.itemId) return;

            const storedItems = readItems();
            if (!storedItems) return;
            const items = storedItems.map(item =>
                item.id === event.target.dataset.itemId
                    ? { ...item, completed: event.target.checked }
                    : item
            );
            save(items);
        });

        list.addEventListener('click', event => {
            if (!(event.target instanceof Element)) return;
            const photoButton = event.target.closest('button[data-photo-action][data-item-id]');
            if (photoButton) {
                const items = readItems();
                if (!items) return;
                const item = items.find(storedItem => storedItem.id === photoButton.dataset.itemId);
                if (!item) return;
                if (item.photo) {
                    openPhoto(item, photoButton);
                } else {
                    pendingPhotoItemId = item.id;
                    photoInput.click();
                }
                return;
            }

            const removeButton = event.target.closest('button.shopping-list-remove[data-item-id]');
            if (!removeButton) return;

            const storedItems = readItems();
            if (!storedItems) return;
            const items = storedItems.filter(item => item.id !== removeButton.dataset.itemId);
            save(items);
        });

        clearCompletedButton.addEventListener('click', () => {
            const storedItems = readItems();
            if (!storedItems) return;
            save(storedItems.filter(item => !item.completed));
        });

        render();
    }
}

class CustomFoodRepository {
    static getAll() {
        try {
            const foods = JSON.parse(localStorage.getItem('osaka-trip-custom-foods') || '[]');
            return Array.isArray(foods) ? foods : [];
        } catch {
            return [];
        }
    }

    static saveAll(foods) {
        localStorage.setItem('osaka-trip-custom-foods', JSON.stringify(foods));
    }
}

class GoogleMapsPlaceLookup {
    static isGoogleMapsUrl(url) {
        try {
            const host = new URL(url).hostname.toLowerCase();
            return host === 'maps.app.goo.gl' || host === 'goo.gl' ||
                host.includes('google.') || host.includes('google.co');
        } catch {
            return false;
        }
    }

    static cleanText(text) {
        return text
            .replace(/ - Google (Maps|マップ).*$/i, '')
            .replace(/,+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    static parseUrl(url) {
        const parsed = new URL(url);
        let name = '';
        let location = '';
        const placeMatch = parsed.pathname.match(/\/place\/([^/]+)/);
        if (placeMatch) {
            name = this.cleanText(decodeURIComponent(placeMatch[1]).replace(/\+/g, ' ').replace(/_/g, ' '));
        }
        const query = parsed.searchParams.get('q') || parsed.searchParams.get('query');
        if (!name && query) {
            name = this.cleanText(decodeURIComponent(query).replace(/\+/g, ' '));
        }
        if (!name) {
            const searchMatch = parsed.pathname.match(/\/search\/([^/]+)/);
            if (searchMatch) {
                name = this.cleanText(decodeURIComponent(searchMatch[1]).replace(/\+/g, ' ').replace(/_/g, ' '));
            }
        }
        if (query && name && query.includes(name)) {
            location = this.cleanText(query.replace(name, '')).replace(/^[-・,\s]+/, '');
        }
        return {
            name,
            location,
            description: name ? 'Google Maps 推薦店家，可補充店家特色或推薦餐點。' : ''
        };
    }

    static async detect(url) {
        let place = this.parseUrl(url);
        try {
            const response = await fetch(url, {
                redirect: 'follow',
                headers: { Accept: 'text/html' }
            });
            if (!response.ok) return place;
            const finalUrl = response.url;
            if (finalUrl && finalUrl !== url) {
                place = { ...place, ...this.parseUrl(finalUrl) };
            }
            const html = await response.text();
            const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
            if (titleMatch) {
                const title = this.cleanText(titleMatch[1].replace(/&amp;/g, '&'));
                if (title && title !== 'Google Maps') place.name = title;
            }
            const metaMatch = html.match(/<meta[^>]+(?:property|name)=["']og:description["'][^>]+content=["']([^"']+)/i);
            if (metaMatch) place.description = this.cleanText(metaMatch[1].replace(/&amp;/g, '&'));
        } catch {
            // URL parsing remains available when Google blocks browser requests.
        }
        return place;
    }
}

function createCustomFoodCard(food) {
    const card = document.createElement('article');
    card.className = 'food-card custom-food-card';
    card.dataset.search = `自訂推薦 google maps ${food.location || ''} ${food.description || ''}`;
    card.dataset.city = getFoodCity(food.location, food.name);

    const icon = document.createElement('div');
    icon.className = 'food-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '📍';

    const content = document.createElement('div');
    content.className = 'food-card-content';
    const location = document.createElement('p');
    location.className = 'food-location';
    location.textContent = food.location || '自行新增';
    const title = document.createElement('h3');
    title.textContent = food.name;
    const description = document.createElement('p');
    description.textContent = food.description || '使用者新增的 Google Maps 推薦。';
    const mapLink = document.createElement('a');
    mapLink.className = 'food-map-link';
    mapLink.href = food.url;
    mapLink.target = '_blank';
    mapLink.rel = 'noopener noreferrer';
    mapLink.append(document.createTextNode('查看地圖 '));
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    mapLink.append(arrow);
    content.append(location, title, description, mapLink);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'custom-food-remove';
    removeButton.textContent = '移除';
    removeButton.addEventListener('click', () => {
        CustomFoodRepository.saveAll(
            CustomFoodRepository.getAll().filter(item => item.url !== food.url)
        );
        card.remove();
        window.refreshFoodSelections?.();
    });

    card.append(icon, content, removeButton);
    return card;
}

function renderFoodGuideItems(foodGuide) {
    const foodList = document.querySelector('#food-page .food-list');
    if (!foodList || !Array.isArray(foodGuide?.items)) return;

    const existingMapUrls = new Set(
        Array.from(foodList.querySelectorAll('.food-map-link'), link => link.href)
    );

    foodGuide.items.forEach(food => {
        if (!food || typeof food.name !== 'string' || typeof food.mapUrl !== 'string') return;

        const mapUrl = new URL(food.mapUrl, document.baseURI).href;
        if (existingMapUrls.has(mapUrl)) return;
        existingMapUrls.add(mapUrl);

        const card = document.createElement('article');
        card.className = 'food-card';
        card.dataset.search = Array.isArray(food.keywords) ? food.keywords.join(' ') : '';
        card.dataset.city = getFoodCity(food.location, food.name);

        const icon = document.createElement('div');
        icon.className = 'food-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = food.icon || '🍽️';

        const content = document.createElement('div');
        content.className = 'food-card-content';
        const location = document.createElement('p');
        location.className = 'food-location';
        location.textContent = food.location || '關西';
        const title = document.createElement('h3');
        title.textContent = food.name;
        const description = document.createElement('p');
        description.textContent = food.description || 'Google 地圖推薦店家。';
        const mapLink = document.createElement('a');
        mapLink.className = 'food-map-link';
        mapLink.href = mapUrl;
        mapLink.target = '_blank';
        mapLink.rel = 'noopener noreferrer';
        mapLink.append(document.createTextNode('查看地圖 '));
        const arrow = document.createElement('span');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '↗';
        mapLink.append(arrow);

        content.append(location, title, description, mapLink);
        card.append(icon, content);
        foodList.append(card);
    });

    window.refreshFoodSelections?.();
    window.refreshFoodRegions?.();
}

class CustomFoodController {
    init() {
        const foodList = document.querySelector('#food-page .food-list');
        const form = document.getElementById('add-food-form');
        const toggleButton = document.getElementById('toggle-add-food');
        const overlay = document.getElementById('add-food-overlay');
        const dialog = overlay?.querySelector('.food-add-dialog');
        const closeButton = document.getElementById('close-add-food');
        const linkInput = document.getElementById('add-food-link');
        const detectButton = document.getElementById('detect-food-link');
        const nameInput = document.getElementById('add-food-name');
        const locationInput = document.getElementById('add-food-location');
        const descriptionInput = document.getElementById('add-food-description');
        const status = document.getElementById('add-food-status');
        const successStatus = document.getElementById('add-food-success');
        if (!foodList || !form || !toggleButton || !overlay || !dialog || !closeButton ||
            !linkInput || !detectButton ||
            !nameInput || !locationInput || !descriptionInput || !status) return;

        CustomFoodRepository.getAll().forEach(food => foodList.append(createCustomFoodCard(food)));
        window.refreshFoodRegions?.();

        const closeModal = () => {
            overlay.hidden = true;
            toggleButton.setAttribute('aria-expanded', 'false');
            toggleButton.setAttribute('aria-label', '新增 Google Maps 推薦');
            toggleButton.textContent = '+';
            toggleButton.focus();
        };

        const openModal = () => {
            overlay.hidden = false;
            toggleButton.setAttribute('aria-expanded', 'true');
            status.textContent = '';
            if (successStatus) successStatus.textContent = '';
            linkInput.focus();
        };

        toggleButton.addEventListener('click', openModal);
        closeButton.addEventListener('click', closeModal);
        overlay.addEventListener('click', event => {
            if (event.target === overlay) closeModal();
        });
        document.addEventListener('keydown', event => {
            if (overlay.hidden) return;
            if (event.key === 'Escape') {
                closeModal();
                return;
            }
            if (event.key !== 'Tab') return;

            const focusableElements = dialog.querySelectorAll(
                'button:not(:disabled), input:not(:disabled), textarea:not(:disabled)'
            );
            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];
            if (event.shiftKey && document.activeElement === firstElement) {
                event.preventDefault();
                lastElement.focus();
            } else if (!event.shiftKey && document.activeElement === lastElement) {
                event.preventDefault();
                firstElement.focus();
            }
        });

        detectButton.addEventListener('click', async () => {
            const url = linkInput.value.trim();
            if (!GoogleMapsPlaceLookup.isGoogleMapsUrl(url)) {
                status.textContent = '請貼上 Google Maps 或 maps.app.goo.gl 的連結。';
                linkInput.focus();
                return;
            }
            detectButton.disabled = true;
            status.textContent = '正在辨識店名與地點……';
            const place = await GoogleMapsPlaceLookup.detect(url);
            if (place.name) nameInput.value = place.name;
            if (place.location) locationInput.value = place.location;
            if (place.description) descriptionInput.value = place.description;
            status.textContent = place.name
                ? '已自動帶入可編輯資料，確認無誤後再新增。'
                : '無法完整辨識，請手動填寫店名、地點與介紹。';
            detectButton.disabled = false;
        });

        form.addEventListener('submit', event => {
            event.preventDefault();
            const url = linkInput.value.trim();
            if (!GoogleMapsPlaceLookup.isGoogleMapsUrl(url)) {
                status.textContent = '請貼上 Google Maps 或 maps.app.goo.gl 的連結。';
                return;
            }
            const name = nameInput.value.trim();
            if (!name) {
                status.textContent = '請填寫店名，或先按「辨識店家」。';
                nameInput.focus();
                return;
            }
            const foods = CustomFoodRepository.getAll();
            if (foods.some(food => food.url === url)) {
                status.textContent = '這個地點已經新增過了。';
                return;
            }
            const food = {
                name,
                location: locationInput.value.trim(),
                description: descriptionInput.value.trim(),
                url
            };
            foods.push(food);
            CustomFoodRepository.saveAll(foods);
            foodList.append(createCustomFoodCard(food));
            window.refreshFoodSelections?.();
            window.refreshFoodRegions?.();
            linkInput.value = '';
            nameInput.value = '';
            locationInput.value = '';
            descriptionInput.value = '';
            const message = `已新增「${name}」，也可以加入抽選。`;
            status.textContent = '';
            if (successStatus) successStatus.textContent = message;
            closeModal();
        });
    }
}

class PwaController {
    constructor() {
        this.installButton = document.getElementById('install-app');
        this.installPrompt = null;
    }

    init() {
        this.setupInstallPrompt();
        this.setupServiceWorker();
    }

    setupInstallPrompt() {
        window.addEventListener('beforeinstallprompt', event => {
            event.preventDefault();
            this.installPrompt = event;
        });

        window.addEventListener('appinstalled', () => {
            this.installPrompt = null;
            if (this.installButton) this.installButton.hidden = true;
        });

        this.installButton?.addEventListener('click', async () => {
            if (this.installPrompt) {
                const promptEvent = this.installPrompt;
                this.installPrompt = null;

                try {
                    await promptEvent.prompt();
                    const choice = await promptEvent.userChoice;
                    if (choice.outcome === 'accepted') {
                        this.installButton.hidden = true;
                    }
                } catch (error) {
                    console.error('無法開啟安裝提示：', error);
                }

                return;
            }

            if (window.matchMedia('(display-mode: standalone)').matches) {
                window.alert('此行程已安裝在主畫面。');
            } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
                window.alert('在 Safari 中點選「分享」按鈕，再選擇「加入主畫面」。');
            } else {
                window.alert('請從瀏覽器選單選擇「安裝應用程式」或「加到主畫面」。');
            }
        });
    }

    setupServiceWorker() {
        if (!('serviceWorker' in navigator)) return;

        window.addEventListener('load', async () => {
            try {
                const registration = await navigator.serviceWorker.register('./service-worker.js');
                registration.update();

                const refreshButton = document.getElementById('screen-refresh-button');
                refreshButton?.addEventListener('click', async () => {
                    refreshButton.classList.add('is-refreshing');
                    refreshButton.disabled = true;

                    try {
                        await registration.update();

                        if (registration.waiting) {
                            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                            return;
                        }

                        if ('caches' in window) {
                            const cacheNames = await caches.keys();
                            await Promise.all(
                                cacheNames
                                    .filter(name => name.startsWith('kansai-itinerary-'))
                                    .map(name => caches.delete(name))
                            );
                        }
                    } catch (error) {
                        console.error('重新整理更新失敗：', error);
                    }

                    window.location.reload();
                });

                registration.addEventListener('updatefound', () => {
                    const newWorker = registration.installing;
                    if (!newWorker) return;

                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            const banner = document.getElementById('pwa-update-banner');
                            if (banner) banner.hidden = false;
                        }
                    });
                });

                navigator.serviceWorker.ready.then(() => {
                    if (registration.waiting) {
                        const banner = document.getElementById('pwa-update-banner');
                        if (banner) banner.hidden = false;
                    }
                });

                const updateButton = document.getElementById('pwa-update-button');
                updateButton?.addEventListener('click', () => {
                    const waitingWorker = registration.waiting;
                    if (waitingWorker) {
                        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
                    } else {
                        window.location.reload();
                    }
                });

                let refreshing = false;
                navigator.serviceWorker.addEventListener('controllerchange', () => {
                    if (refreshing) return;
                    refreshing = true;
                    window.location.reload();
                });
            } catch (error) {
                console.error('離線支援註冊失敗：', error);
            }
        });
    }
}

class TravelApp {
    start() {
        new PageNavigationController().init();
        new FoodSearchController().init();
        new CustomFoodController().init();
        new FoodPickerController().init();
        new ExpenseController().init();
        new ShoppingListController().init();
        new PwaController().init();

        loadTripData()
            .then(tripData => {
                new ItineraryController(tripData).render();
                renderFoodGuideItems(tripData.foodGuide);
            })
            .catch(error => {
                console.error('載入行程資料失敗：', error);
                const container = document.getElementById('itinerary-list');
                if (!container) return;

                const message = document.createElement('p');
                message.className = 'itinerary-load-error';
                message.setAttribute('role', 'alert');
                message.textContent = '行程資料載入失敗，請確認行程資料檔案後重新整理。';
                container.replaceChildren(message);
            });
    }
}

document.addEventListener('DOMContentLoaded', () => new TravelApp().start());