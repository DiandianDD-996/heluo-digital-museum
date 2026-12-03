<script setup lang="ts">
import '../styles/07-admin.css'
import { ref, toRef } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import AdminShell from '../components/AdminShell.vue'
import AdminSelect from '../components/AdminSelect.vue'
import FluidButton from '../components/FluidButton.vue'
import InlineStatus from '../components/InlineStatus.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AdminTabs from '../components/AdminTabs.vue'
import AdminActionButton from '../components/AdminActionButton.vue'
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue'
import {
  LEGACY_OPERATION_TABS as operationTabs,
  type LegacyAdminTab as Tab,
  useAdminOperationsLegacy,
} from '../composables/useAdminOperationsLegacy'

const props = defineProps<{ lockedTab?: Tab }>()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const createFormElement = ref<HTMLFormElement | null>(null)
const editFormElement = ref<HTMLFormElement | HTMLFormElement[] | null>(null)

const {
  tab,
  isStandalone,
  shellTitle,
  shellDescription,
  workspaceShortcuts,
  listState,
  loading,
  error,
  message,
  page,
  totalPages,
  keyword,
  statusFilter,
  drawerMode,
  editingProduct,
  pendingActions,
  confirmationPending,
  confirmation,
  summary,
  guideOverview,
  checkInCodes,
  users,
  appointments,
  products,
  orders,
  filteredSlots,
  filteredAppointments,
  filteredProducts,
  filteredOrders,
  filteredExhibits,
  filteredLogs,
  artifacts,
  userForm,
  slotForm,
  createProductForm,
  editProductForm,
  exhibitForm,
  canCreateOnTab,
  createCtaLabel,
  drawerTitle,
  drawerKicker,
  activeItems,
  searchPlaceholder,
  pendingAppointmentCount,
  lowStockProductCount,
  paidOrderCount,
  signalWidth,
  unsaved,
  load,
  checkInAppointment,
  switchGuideMode,
  invalidateGuideCache,
  action,
  isPending,
  openCreateDrawer,
  closeDrawer,
  switchTab,
  refreshList,
  clearFilters,
  goToPage,
  createUser,
  createSlot,
  createProduct,
  beginProductEdit,
  saveProduct,
  createExhibit,
  cancelProductEdit,
  confirmAction,
} = useAdminOperationsLegacy({
  lockedTab: toRef(props, 'lockedTab'),
  auth,
  route,
  router,
  createFormElement,
  editFormElement,
})
</script>

<template>
  <AdminShell v-if="auth.isAdmin" :title="shellTitle" :description="shellDescription" :section="isStandalone ? tab : 'operations'">
    <template #header-actions>
      <button
        v-if="canCreateOnTab"
        type="button"
        class="admin-primary-btn"
        data-testid="admin-ops-open-create-drawer"
        @click="openCreateDrawer"
      >
        {{ createCtaLabel }}
      </button>
      <RouterLink class="admin-header-link" :to="isStandalone ? '/admin' : '/admin/artifacts'">
        {{ isStandalone ? '返回运营看板 →' : '查看馆藏文物 →' }}
      </RouterLink>
    </template>
    <InlineStatus :message="message" kind="success" /><InlineStatus :message="error || listState[tab].error" kind="error" />
    <nav v-if="!isStandalone && workspaceShortcuts.length" class="admin-v2-shortcuts" data-testid="admin-v2-shortcuts" aria-label="后台 2.0 独立工作台">
      <span class="admin-v2-shortcuts__label">后台 2.0 独立工作台</span>
      <RouterLink v-for="item in workspaceShortcuts" :key="item.to" class="admin-v2-shortcuts__link" :to="item.to">{{ item.label }}</RouterLink>
    </nav>
    <section v-if="summary && !isStandalone" class="dashboard-summary dashboard-summary--operations" data-glass="light" aria-label="运营概览">
      <article><span>用户总数</span><strong>{{ summary.userCount }}</strong><small>人</small></article>
      <article>
        <span>预约与今日核销</span>
        <strong>{{ summary.appointmentCount }}</strong>
        <small>待确认 {{ summary.pendingAppointmentCount ?? pendingAppointmentCount }} · 今日核销 {{ summary.checkedInTodayCount ?? 0 }}</small>
      </article>
      <article>
        <span>订单总数</span>
        <strong>{{ summary.orderCount }}</strong>
        <small>已支付 {{ summary.orderStatusCounts?.PAID ?? paidOrderCount }} · 已完成 {{ summary.orderStatusCounts?.COMPLETED ?? 0 }}</small>
      </article>
      <article><span>累计销售额</span><strong>¥ {{ summary.salesAmount }}</strong><small>模拟支付</small></article>
    </section>
    <div class="admin-operations-grid" :class="{ 'admin-operations-grid--standalone': isStandalone }">
      <section class="admin-operations-main">
        <div class="admin-toolbar admin-toolbar--operations">
          <AdminTabs v-if="!isStandalone" :model-value="tab" :tabs="operationTabs" label="运营模块" panel-id="admin-operations-panel" @update:model-value="switchTab($event as Tab)" />
          <div class="admin-list-filters">
            <label class="admin-filter-field admin-filter-field--search">
              <span class="admin-filter-field__label">{{ tab === 'users' ? '查找用户' : '筛选当前列表' }}</span>
              <input v-model.trim="keyword" type="search" :placeholder="searchPlaceholder" @keyup.enter="refreshList" />
            </label>
            <label class="admin-filter-field">
              <span class="admin-filter-field__label">状态</span>
              <select v-model="statusFilter" :disabled="!['appointments', 'products', 'orders'].includes(tab)" @change="refreshList">
                <option value="">全部状态</option>
                <option v-if="tab === 'appointments'" value="PENDING">待确认</option>
                <option v-if="tab === 'appointments'" value="CONFIRMED">已确认</option>
                <option v-if="tab === 'appointments' || tab === 'orders'" value="CANCELLED">已取消</option>
                <option v-if="tab === 'appointments' || tab === 'orders'" value="COMPLETED">已完成</option>
                <option v-if="tab === 'products'" value="DRAFT">草稿</option>
                <option v-if="tab === 'products'" value="PUBLISHED">已上架</option>
                <option v-if="tab === 'products'" value="WITHDRAWN">已下架</option>
                <option v-if="tab === 'orders'" value="PAID">已支付</option>
                <option v-if="tab === 'orders'" value="PENDING_PAYMENT">待支付</option>
              </select>
            </label>
            <button class="admin-text-button" type="button" @click="clearFilters">清除</button>
          </div>
          <strong class="admin-count">{{ listState[tab].total }} 项</strong>
        </div>
        <div v-if="loading" class="state-panel">正在加载运营数据…</div>
        <div v-else-if="listState[tab].error" class="state-panel state-panel--action"><InlineStatus kind="error" :message="listState[tab].error" /><button class="state-panel__action" type="button" @click="load">重试</button></div>
        <section v-else id="admin-operations-panel" class="admin-operation-panel" data-glass="light" data-glass-controls role="tabpanel" :aria-labelledby="`admin-operations-panel-tab-${tab}`" tabindex="0">
          <div v-if="activeItems.length === 0" class="state-panel">当前模块暂无记录。</div>
          <div v-else class="admin-list admin-list--operations" data-glass-collection>
            <article v-for="item in users" v-if="tab === 'users'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.status" /><span>{{ item.roles.join('、') }}</span></div><h3>{{ item.nickname }} <small>@{{ item.username }}</small></h3><p>{{ item.email || '未绑定邮箱' }}</p></div><div class="admin-actions"><AdminActionButton v-if="!item.roles.includes('ADMIN') && item.status === 'ACTIVE'" :disabled="isPending('/admin/users/' + item.id + '/status', 'PATCH')" action="disable" @click="action(`/admin/users/${item.id}/status`, 'PATCH', { status: 'DISABLED' }, '用户已禁用。')">禁用</AdminActionButton><AdminActionButton v-if="!item.roles.includes('ADMIN') && item.status === 'DISABLED'" :disabled="isPending('/admin/users/' + item.id + '/status', 'PATCH')" action="restore" @click="action(`/admin/users/${item.id}/status`, 'PATCH', { status: 'ACTIVE' }, '用户已恢复。')">恢复</AdminActionButton><AdminActionButton v-if="item.email" :disabled="isPending('/admin/users/' + item.id + '/reset-password')" action="email" @click="action(`/admin/users/${item.id}/reset-password`, 'POST', undefined, '密码重置邮件已提交发送。')">发送重置邮件</AdminActionButton></div></article>
            <article v-for="item in filteredSlots" v-else-if="tab === 'slots'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.status" /><span>已预约 {{ item.reservedPeople }}/{{ item.capacity }}</span></div><h3>{{ item.visitDate }}</h3><p>{{ item.startTime }}–{{ item.endTime }}</p></div></article>
            <article v-for="item in filteredAppointments" v-else-if="tab === 'appointments'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.status" /><span>{{ item.visitDate }} {{ item.startTime }}–{{ item.endTime }}</span><span v-if="item.appointmentNo" class="font-mono">{{ item.appointmentNo }}</span></div><h3>{{ item.contactName }} · {{ item.visitorCount }} 人</h3><p>{{ item.contactPhone }}<template v-if="item.verificationCode"> · 核验码 <strong class="font-mono">{{ item.verificationCode }}</strong></template></p></div><div class="admin-actions"><div v-if="item.status === 'CONFIRMED'" class="admin-checkin-inline"><input v-model.trim="checkInCodes[item.id]" class="admin-checkin-input" maxlength="10" placeholder="10位核验码" :aria-label="`${item.contactName} 入馆核验码`" /><AdminActionButton data-testid="admin-checkin-btn" :disabled="isPending('/admin/appointments/' + item.id + '/check-in')" action="confirm" @click="checkInAppointment(item)">凭码核销</AdminActionButton></div><AdminActionButton v-if="item.status === 'PENDING'" :disabled="isPending('/admin/appointments/' + item.id + '/confirm')" action="confirm" @click="action(`/admin/appointments/${item.id}/confirm`, 'POST', undefined, '预约已确认，已记录通知。')">确认</AdminActionButton><AdminActionButton v-if="item.status === 'PENDING' || item.status === 'CONFIRMED'" :disabled="isPending('/admin/appointments/' + item.id + '/cancel')" action="cancel" @click="action(`/admin/appointments/${item.id}/cancel`, 'POST', { reason: '管理员运营取消' }, '预约已取消。')">取消</AdminActionButton><AdminActionButton v-if="item.status === 'CONFIRMED'" :disabled="isPending('/admin/appointments/' + item.id + '/complete')" action="complete" @click="action(`/admin/appointments/${item.id}/complete`, 'POST', undefined, '预约已标记完成。')">标记完成</AdminActionButton></div></article>
            <article v-for="item in filteredProducts" v-else-if="tab === 'products'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.deleted ? 'DISABLED' : item.status" /><span>{{ item.sku }}</span></div><h3>{{ item.name }} · ¥ {{ item.price }}</h3><p>库存 {{ item.stockQuantity }}，已锁定 {{ item.lockedStock }}，可售 {{ Math.max(0, item.stockQuantity - item.lockedStock) }}</p></div><div class="admin-actions"><AdminActionButton v-if="!item.deleted" action="edit" @click="beginProductEdit(item)">编辑</AdminActionButton><AdminActionButton v-if="!item.deleted && item.status !== 'PUBLISHED'" action="shelf" :disabled="isPending('/admin/products/' + item.id + '/on-shelf')" @click="action(`/admin/products/${item.id}/on-shelf`)">上架</AdminActionButton><AdminActionButton v-if="!item.deleted && item.status === 'PUBLISHED'" action="unshelf" :disabled="isPending('/admin/products/' + item.id + '/off-shelf')" @click="action(`/admin/products/${item.id}/off-shelf`)">下架</AdminActionButton><AdminActionButton v-if="!item.deleted" action="delete" :disabled="isPending('/admin/products/' + item.id, 'DELETE')" @click="action(`/admin/products/${item.id}`, 'DELETE')">删除</AdminActionButton><AdminActionButton v-if="item.deleted" action="restore" :disabled="isPending('/admin/products/' + item.id + '/restore')" @click="action(`/admin/products/${item.id}/restore`)">恢复</AdminActionButton></div></article>
            <article v-for="item in filteredOrders" v-else-if="tab === 'orders'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.status" /><span>{{ item.orderNo }}</span></div><h3>¥ {{ item.payableAmount }}</h3><p>{{ item.notificationEmail }}</p></div><div class="admin-actions"><AdminActionButton v-if="item.status === 'PAID'" :disabled="isPending('/admin/orders/' + item.id + '/complete')" action="complete" @click="action(`/admin/orders/${item.id}/complete`, 'POST', undefined, '订单已标记完成。')">标记完成</AdminActionButton></div></article>
            <article v-for="item in filteredExhibits" v-else-if="tab === 'exhibits'" :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><StatusBadge :status="item.deleted ? 'DISABLED' : item.status" /><span>{{ item.artifactPublished ? '关联文物已公开' : '关联文物未公开' }}</span></div><h3>{{ item.title }}</h3><p>{{ item.artifactTitle }} · /exhibits/{{ item.slug }}</p></div><div class="admin-actions"><AdminActionButton v-if="!item.deleted && item.status !== 'PUBLISHED'" :disabled="isPending('/admin/exhibits/' + item.id + '/publish')" action="publish" @click="action(`/admin/exhibits/${item.id}/publish`)">发布</AdminActionButton><AdminActionButton v-if="!item.deleted && item.status === 'PUBLISHED'" :disabled="isPending('/admin/exhibits/' + item.id + '/withdraw')" action="withdraw" @click="action(`/admin/exhibits/${item.id}/withdraw`)">撤回</AdminActionButton><AdminActionButton v-if="!item.deleted" :disabled="isPending('/admin/exhibits/' + item.id, 'DELETE')" action="delete" @click="action(`/admin/exhibits/${item.id}`, 'DELETE')">删除</AdminActionButton><AdminActionButton v-if="item.deleted" :disabled="isPending('/admin/exhibits/' + item.id + '/restore')" action="restore" @click="action(`/admin/exhibits/${item.id}/restore`)">恢复</AdminActionButton></div></article>
            <article v-for="item in filteredLogs" v-else :key="item.id"><div class="admin-record-copy"><div class="admin-record-meta"><span>{{ item.createdAt }}</span><span>{{ item.module }} · {{ item.action }}</span></div><h3>{{ item.actorUsername }}</h3><p>{{ item.targetType }} #{{ item.targetId || '—' }}</p></div></article>
            <nav v-if="totalPages > 1" class="admin-pagination" aria-label="后台列表分页"><button type="button" :disabled="loading || page === 1" @click="goToPage(page - 1)">上一页</button><span>{{ page }} / {{ totalPages }}</span><button type="button" :disabled="loading || page === totalPages" @click="goToPage(page + 1)">下一页</button></nav>
          </div>
        </section>
      </section>
      <aside v-if="!isStandalone" class="admin-insights" data-glass="light" aria-label="运营趋势">
        <div class="admin-insights__header"><strong>03</strong><span>运营态势与 AI 治理</span></div>

        <section v-if="guideOverview" class="admin-observability-card" data-testid="admin-guide-governance" aria-label="洛笙 AI 运行治理">
          <div class="admin-observability-card__head">
            <h3>洛笙 AI 向导</h3>
            <span class="admin-observability-tag" :class="{ 'is-paused': guideOverview.paused || guideOverview.runtimeMode === 'PAUSED' }">
              {{ guideOverview.runtimeMode }}
            </span>
          </div>
          <dl class="admin-guide-metrics">
            <div><dt>今日对话配额</dt><dd>{{ guideOverview.usedToday }} / {{ guideOverview.dailyLimit }}</dd></div>
            <div><dt>当前并发流</dt><dd>{{ guideOverview.inFlight }}</dd></div>
            <div><dt>馆藏确定降级</dt><dd>{{ guideOverview.degradationCount }}</dd></div>
            <div><dt>红线合规拦截</dt><dd>{{ guideOverview.redlineBlockCount }}</dd></div>
          </dl>
          <div class="admin-mode-segmented" role="group" aria-label="洛笙运行模式">
            <button
              type="button"
              data-testid="guide-mode-normal"
              title="智能模型模式"
              :class="{ active: guideOverview.runtimeMode === 'NORMAL' }"
              :disabled="isPending('/admin/guide/runtime-mode')"
              @click="switchGuideMode('NORMAL')"
            >
              智能
            </button>
            <button
              type="button"
              data-testid="guide-mode-deterministic"
              title="馆藏确定兜底模式"
              :class="{ active: guideOverview.runtimeMode === 'DETERMINISTIC' }"
              :disabled="isPending('/admin/guide/runtime-mode')"
              @click="switchGuideMode('DETERMINISTIC')"
            >
              兜底
            </button>
            <button
              type="button"
              data-testid="guide-mode-paused"
              title="暂停对外对话服务"
              :class="{ active: guideOverview.runtimeMode === 'PAUSED' }"
              :disabled="isPending('/admin/guide/runtime-mode')"
              @click="switchGuideMode('PAUSED')"
            >
              暂停
            </button>
          </div>
          <button
            type="button"
            class="admin-cache-btn"
            data-testid="guide-cache-invalidate"
            :disabled="isPending('/admin/guide/cache/invalidate')"
            @click="invalidateGuideCache"
          >
            刷新馆藏知识缓存
          </button>
        </section>

        <section v-if="summary?.upcoming7dSlots?.length" class="admin-observability-card" data-testid="admin-upcoming-slots" aria-label="未来 7 日预约承载">
          <div class="admin-observability-card__head">
            <h3>未来 7 日时段承载</h3>
            <span class="font-mono">{{ summary.upcoming7dSlots.length }}D</span>
          </div>
          <ul class="admin-slot-bars">
            <li v-for="day in summary.upcoming7dSlots" :key="day.visitDate">
              <span>{{ day.visitDate.slice(5) }}</span>
              <span class="admin-slot-bars__track" aria-hidden="true">
                <i :style="{ width: day.capacity > 0 ? `${Math.min(100, Math.round((day.reservedPeople / day.capacity) * 100))}%` : '0%' }"></i>
              </span>
              <span>{{ day.reservedPeople }}/{{ day.capacity }}</span>
            </li>
          </ul>
        </section>

        <section v-if="summary?.lowStockProducts?.length" class="admin-observability-card" data-testid="admin-low-stock" aria-label="低库存商品预警">
          <div class="admin-observability-card__head">
            <h3>低库存预警（≤5 件）</h3>
            <span class="admin-observability-tag is-paused">{{ summary.lowStockProducts.length }} SKU</span>
          </div>
          <ul class="admin-lowstock-list">
            <li v-for="sku in summary.lowStockProducts" :key="sku.id">
              <span>{{ sku.name }}</span>
              <em>余 {{ sku.availableStock }}</em>
            </li>
          </ul>
        </section>

        <article><span>待处理预约</span><strong>{{ summary?.pendingAppointmentCount ?? pendingAppointmentCount }}</strong><small>全局待确认记录</small><div class="admin-insight__signal admin-insight__signal--warning" aria-hidden="true"><i :style="{ width: signalWidth(summary?.pendingAppointmentCount ?? pendingAppointmentCount, Math.max(1, summary?.appointmentCount ?? appointments.length)) }"></i></div></article>
        <article><span>库存预警</span><strong>{{ summary?.lowStockProducts ? summary.lowStockProducts.length : lowStockProductCount }}</strong><small>{{ summary?.lowStockProducts ? '可售库存 ≤ 5 件' : '可售库存低于 20 件' }}</small><div class="admin-insight__signal admin-insight__signal--danger" aria-hidden="true"><i :style="{ width: signalWidth(summary?.lowStockProducts ? summary.lowStockProducts.length : lowStockProductCount, Math.max(1, products.length || 3)) }"></i></div></article>
        <article><span>待处理订单</span><strong>{{ summary?.orderStatusCounts?.PAID ?? paidOrderCount }}</strong><small>已支付、待运营完成</small><div class="admin-insight__signal admin-insight__signal--success" aria-hidden="true"><i :style="{ width: signalWidth(summary?.orderStatusCounts?.PAID ?? paidOrderCount, Math.max(1, summary?.orderCount ?? orders.length)) }"></i></div></article>
      </aside>
    </div>

    <!-- Slide-Over Create / Edit Operations Drawer -->
    <div v-if="drawerMode !== 'closed'" class="admin-drawer-backdrop" @click.self="closeDrawer">
      <aside class="admin-drawer" data-testid="admin-operations-drawer" role="region" :aria-label="drawerTitle">
        <header class="admin-drawer__head">
          <div class="admin-drawer__title">
            <span>{{ drawerKicker }}</span>
            <h2>{{ drawerTitle }}</h2>
          </div>
          <button type="button" class="admin-drawer__close" aria-label="关闭操作抽屉" @click="closeDrawer">×</button>
        </header>

        <div class="admin-drawer__body">
          <InlineStatus v-if="error" :message="error" kind="error" />

          <template v-if="drawerMode === 'create'">
            <form v-if="tab === 'users'" ref="createFormElement" :inert="pendingActions.length > 0" class="admin-inline-form admin-drawer-form" @submit.prevent="createUser">
              <label><span>用户名</span><input v-model.trim="userForm.username" required pattern="[A-Za-z0-9_]{3,32}" autocomplete="off" /></label>
              <label><span>初始密码 <em>至少 8 位</em></span><input v-model="userForm.password" type="password" minlength="8" required autocomplete="new-password" /></label>
              <label><span>昵称</span><input v-model.trim="userForm.nickname" required /></label>
              <label><span>邮箱 <em>可选</em></span><input v-model.trim="userForm.email" type="email" /></label>
              <label><span>手机号 <em>可选</em></span><input v-model.trim="userForm.phone" /></label>
              <div class="admin-form-actions"><FluidButton type="submit" block :loading="isPending('/admin/users')">创建账号</FluidButton><FluidButton variant="ghost" block type="button" :disabled="pendingActions.length > 0" @click="closeDrawer">取消</FluidButton></div>
            </form>

            <form v-else-if="tab === 'slots'" ref="createFormElement" :inert="pendingActions.length > 0" class="admin-inline-form admin-drawer-form" @submit.prevent="createSlot">
              <label><span>参观日期</span><input v-model="slotForm.visitDate" type="date" required /></label>
              <div class="admin-form-grid">
                <label><span>开始时间</span><input v-model="slotForm.startTime" type="time" required /></label>
                <label><span>结束时间</span><input v-model="slotForm.endTime" type="time" required /></label>
              </div>
              <label><span>可预约人数</span><input v-model.number="slotForm.capacity" type="number" min="1" max="500" required /></label>
              <label><span>初始状态</span><AdminSelect v-model="slotForm.status" :options="[{ label: '开放', value: 'OPEN' }, { label: '关闭', value: 'CLOSED' }, { label: '取消', value: 'CANCELLED' }]" /></label>
              <div class="admin-form-actions"><FluidButton type="submit" block :loading="isPending('/admin/appointment-slots')">创建时段</FluidButton><FluidButton variant="ghost" block type="button" :disabled="pendingActions.length > 0" @click="closeDrawer">取消</FluidButton></div>
            </form>

            <form v-else-if="tab === 'products'" ref="createFormElement" :inert="pendingActions.length > 0" class="admin-inline-form admin-drawer-form" @submit.prevent="createProduct">
              <div class="admin-form-grid">
                <label><span>SKU</span><input v-model.trim="createProductForm.sku" required /></label>
                <label><span>商品名称</span><input v-model.trim="createProductForm.name" required /></label>
              </div>
              <label><span>URL 标识</span><input v-model.trim="createProductForm.slug" pattern="[a-z0-9-]{3,180}" required /></label>
              <div class="admin-form-grid">
                <label><span>价格</span><input v-model.number="createProductForm.price" type="number" min="0.01" step="0.01" required /></label>
                <label><span>库存</span><input v-model.number="createProductForm.stockQuantity" type="number" min="0" required /></label>
              </div>
              <label><span>封面路径 <em>可选</em></span><input v-model.trim="createProductForm.coverImageUrl" /></label>
              <label><span>摘要 <em>可选</em></span><input v-model.trim="createProductForm.summary" /></label>
              <div class="admin-form-actions"><FluidButton type="submit" block :loading="isPending('/admin/products')">创建商品</FluidButton><FluidButton variant="ghost" block type="button" :disabled="pendingActions.length > 0" @click="closeDrawer">取消</FluidButton></div>
            </form>

            <form v-else-if="tab === 'exhibits'" ref="createFormElement" :inert="pendingActions.length > 0" class="admin-inline-form admin-drawer-form" @submit.prevent="createExhibit">
              <label><span>关联文物</span><AdminSelect v-model="exhibitForm.artifactId" placeholder="请选择关联文物" required :options="artifacts.filter(x => !x.deleted).map(artifact => ({ label: artifact.title, value: artifact.id }))" /></label>
              <div class="admin-form-grid">
                <label><span>展项名称</span><input v-model.trim="exhibitForm.title" required /></label>
                <label><span>显示编号 <em>可选</em></span><input v-model.trim="exhibitForm.displayNo" maxlength="32" /></label>
              </div>
              <label><span>URL 标识</span><input v-model.trim="exhibitForm.slug" pattern="[a-z0-9-]{3,180}" required /></label>
              <label><span>模型 Web 路径</span><input v-model.trim="exhibitForm.modelUrl" required /></label>
              <div class="admin-form-grid">
                <label><span>原创资产编号</span><input v-model.trim="exhibitForm.modelSourceRef" required /></label>
                <label><span>模型字节数</span><input v-model.number="exhibitForm.modelSizeBytes" type="number" min="1" required /></label>
              </div>
              <div class="admin-form-grid">
                <label><span>移动模型路径 <em>可选，需与大小同时填写</em></span><input v-model.trim="exhibitForm.mobileModelUrl" maxlength="500" /></label>
                <label><span>移动模型字节数 <em>可选</em></span><input v-model.number="exhibitForm.mobileModelSizeBytes" type="number" min="1" /></label>
              </div>
              <div class="admin-form-grid">
                <label><span>来源说明 <em>可选</em></span><input v-model.trim="exhibitForm.sourceCredit" maxlength="255" /></label>
                <label><span>来源链接 <em>可选</em></span><input v-model.trim="exhibitForm.sourceUrl" type="url" /></label>
              </div>
              <div class="admin-form-grid">
                <label><span>许可说明 <em>可选</em></span><input v-model.trim="exhibitForm.licenseLabel" maxlength="128" /></label>
                <label><span>展示位置 <em>可选</em></span><input v-model.trim="exhibitForm.collectionLocation" maxlength="255" /></label>
              </div>
              <label><span>封面路径 <em>可选</em></span><input v-model.trim="exhibitForm.coverImageUrl" /></label>
              <label><span>摘要 <em>可选</em></span><input v-model.trim="exhibitForm.summary" /></label>
              <div class="admin-form-actions"><FluidButton type="submit" block :loading="isPending('/admin/exhibits')">创建展项</FluidButton><FluidButton variant="ghost" block type="button" :disabled="pendingActions.length > 0" @click="closeDrawer">取消</FluidButton></div>
            </form>
          </template>

          <form
            v-else-if="drawerMode === 'edit-product' && editingProduct"
            ref="editFormElement"
            :inert="pendingActions.length > 0"
            class="admin-product-edit admin-drawer-form"
            @submit.prevent="saveProduct(editingProduct)"
          >
            <div class="admin-form-grid">
              <label><span>SKU</span><input v-model.trim="editProductForm.sku" required /></label>
              <label><span>名称</span><input v-model.trim="editProductForm.name" required /></label>
            </div>
            <label><span>URL 标识</span><input v-model.trim="editProductForm.slug" pattern="[a-z0-9-]{3,180}" required /></label>
            <div class="admin-form-grid">
              <label><span>价格</span><input v-model.number="editProductForm.price" type="number" min="0.01" step="0.01" required /></label>
              <label><span>库存</span><input v-model.number="editProductForm.stockQuantity" type="number" :min="editingProduct.lockedStock" required /></label>
            </div>
            <label><span>封面路径</span><input v-model.trim="editProductForm.coverImageUrl" /></label>
            <label><span>摘要</span><input v-model.trim="editProductForm.summary" /></label>
            <label><span>描述</span><textarea v-model.trim="editProductForm.description" rows="4"></textarea></label>
            <div class="admin-form-actions">
              <FluidButton type="submit" block :loading="isPending('/admin/products/' + editingProduct.id, 'PATCH')">保存修改</FluidButton>
              <FluidButton type="button" variant="ghost" block :disabled="isPending('/admin/products/' + editingProduct.id, 'PATCH')" @click="cancelProductEdit">取消</FluidButton>
            </div>
          </form>
        </div>
      </aside>
    </div>

    <AdminConfirmDialog v-if="confirmation" :open="Boolean(confirmation)" :title="confirmation.title" :message="confirmation.message" :confirm-label="confirmation.confirmLabel" :pending="confirmationPending" @confirm="confirmAction" @cancel="confirmation = null" />
    <AdminConfirmDialog v-if="unsaved.open.value" :open="unsaved.open.value" title="还有未保存的表单" message="保存当前表单后继续，或放弃本次修改。" :error="error" confirm-label="保存并继续" secondary-label="放弃修改" cancel-label="继续编辑" :pending="unsaved.pending.value" @confirm="unsaved.decide('save')" @secondary="unsaved.decide('discard')" @cancel="unsaved.decide('continue')" />
  </AdminShell>
</template>
